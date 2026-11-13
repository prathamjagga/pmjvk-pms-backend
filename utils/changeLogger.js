"use strict";

// Records the earlier and new value of every row changed or deleted through Sequelize, as
// type "change" entries in the daily log file, so a change can be looked up and reverted.
//
// Each entry holds: table, primaryKey, `before` (old values) and `after` (new values), plus
// requestId (same id as the API entry that caused it), user, URL and IP.
//
// Covers instance.save()/instance.update()/instance.destroy() and Model.update()/Model.destroy().
// Not covered: raw SQL (sequelize.query), upsert(), bulkCreate({ updateOnDuplicate }).
//
// The same file is used in pms-backend and pmjvk-fms-ms; each passes its own `sink`
// (where entries go), `currentActor` and `redact`.

const MAX_ROWS = Number.parseInt(process.env.CHANGE_LOG_MAX_ROWS || "1000", 10);
const IGNORED_FIELDS = new Set(["updatedAt", "updated_at"]);

const registerChangeLogHooks = (sequelize, { service, sink, currentActor, redact, skipModels = [] }) => {
  if (process.env.CHANGE_LOG_ENABLED === "false") return;
  const skip = new Set(skipModels);
  const shouldTrack = (model) => model && !skip.has(model.name);

  const pkOf = (model, row) => {
    const pk = {};
    for (const key of model.primaryKeyAttributes) pk[key] = row[key];
    return pk;
  };

  const sameValue = (a, b) => {
    if (a instanceof Date || b instanceof Date) return new Date(a).getTime() === new Date(b).getTime();
    if (a !== null && b !== null && typeof a === "object") return JSON.stringify(a) === JSON.stringify(b);
    // DECIMAL columns come back as strings: "10.00" vs 10
    const bothNumeric = a !== null && b !== null && a !== undefined && b !== undefined && a !== "" && b !== ""
      && !Number.isNaN(Number(a)) && !Number.isNaN(Number(b));
    return bothNumeric ? Number(a) === Number(b) : a === b;
  };

  const baseEntry = (model, action) => {
    const tableName = model.getTableName?.();
    return {
      service,
      type: "change",
      action,
      table: typeof tableName === "object" ? `${tableName.schema}.${tableName.tableName}` : tableName || model.name,
      ...currentActor(),
    };
  };

  // Written only once the change is really in the DB: after commit when inside a transaction.
  const logWhenCommitted = (options, entry) => {
    const at = new Date();
    const write = () => {
      try { sink({ ...entry, at }); } catch (err) { console.error("[CHANGE LOG] failed:", err.message); }
    };
    if (options?.transaction?.afterCommit) options.transaction.afterCommit(write);
    else write();
  };

  // ---- instance-level: instance.save() / instance.update() / instance.destroy() ----
  // Old values are captured in the before-hook (they are gone after the save) and written in the
  // after-hook, so a save that fails is never logged.
  const pending = new WeakMap();

  const beforeInstanceUpdate = (instance) => {
    const model = instance.constructor;
    if (!shouldTrack(model)) return;
    const before = {};
    const after = {};
    for (const field of (instance.changed() || []).filter((f) => !IGNORED_FIELDS.has(f))) {
      const oldVal = instance.previous(field);
      const newVal = instance.getDataValue(field);
      if (sameValue(oldVal, newVal)) continue;
      before[field] = oldVal;
      after[field] = newVal;
    }
    if (!Object.keys(before).length) return;
    pending.set(instance, {
      ...baseEntry(model, "UPDATE"),
      primaryKey: pkOf(model, instance.dataValues),
      before: redact(before),
      after: redact(after),
    });
  };

  const beforeInstanceDestroy = (instance, options) => {
    const model = instance.constructor;
    if (!shouldTrack(model)) return;
    pending.set(instance, {
      ...baseEntry(model, model.options.paranoid && !options.force ? "SOFT_DELETE" : "DELETE"),
      primaryKey: pkOf(model, instance.dataValues),
      before: redact({ ...instance.dataValues }),
    });
  };

  const afterInstanceChange = (instance, options) => {
    const entry = pending.get(instance);
    if (!entry) return;
    pending.delete(instance);
    logWhenCommitted(options, entry);
  };

  // ---- bulk: Model.update(values, { where }) / Model.destroy({ where }) ----
  // Sequelize does not hand bulk hooks the old rows, so they are read just before the statement.
  const fetchRowsBefore = (model, options, fields) => {
    const attributes = fields
      ? [...new Set([...model.primaryKeyAttributes, ...fields])].filter((a) => model.rawAttributes[a])
      : undefined;
    return model.findAll({
      where: options.where,
      attributes,
      transaction: options.transaction,
      paranoid: options.paranoid,
      limit: MAX_ROWS + 1,
      raw: true,
      logging: false,
    });
  };

  const beforeBulkUpdate = async (options) => {
    const model = options.model;
    // individualHooks: Sequelize runs the instance hooks per row, which already log the change.
    if (!shouldTrack(model) || options.individualHooks) return;
    const fields = (options.fields || Object.keys(options.attributes || {})).filter((f) => !IGNORED_FIELDS.has(f));
    if (!fields.length) return;
    try {
      options._changeLogRows = await fetchRowsBefore(model, options, fields);
      options._changeLogFields = fields;
    } catch (err) {
      console.error(`[CHANGE LOG] could not read old values for ${model.name}:`, err.message);
    }
  };

  const afterBulkUpdate = (options) => {
    const rows = options._changeLogRows;
    if (!rows?.length) return;
    const model = options.model;
    const newValues = options.attributes || {};
    for (const row of rows.slice(0, MAX_ROWS)) {
      const before = {};
      const after = {};
      for (const field of options._changeLogFields) {
        if (!(field in newValues) || sameValue(row[field], newValues[field])) continue;
        before[field] = row[field];
        after[field] = newValues[field];
      }
      if (!Object.keys(before).length) continue;
      logWhenCommitted(options, {
        ...baseEntry(model, "UPDATE"),
        primaryKey: pkOf(model, row),
        before: redact(before),
        after: redact(after),
      });
    }
    if (rows.length > MAX_ROWS) {
      logWhenCommitted(options, {
        ...baseEntry(model, "UPDATE_TRUNCATED"),
        note: `More than ${MAX_ROWS} rows matched; only the first ${MAX_ROWS} were logged.`,
      });
    }
  };

  const beforeBulkDestroy = async (options) => {
    const model = options.model;
    if (!shouldTrack(model) || options.individualHooks) return;
    try {
      options._changeLogRows = await fetchRowsBefore(model, options);
    } catch (err) {
      console.error(`[CHANGE LOG] could not read rows before delete on ${model.name}:`, err.message);
    }
  };

  const afterBulkDestroy = (options) => {
    const rows = options._changeLogRows;
    if (!rows?.length) return;
    const model = options.model;
    const action = model.options.paranoid && !options.force ? "SOFT_DELETE" : "DELETE";
    for (const row of rows.slice(0, MAX_ROWS)) {
      logWhenCommitted(options, { ...baseEntry(model, action), primaryKey: pkOf(model, row), before: redact(row) });
    }
    if (rows.length > MAX_ROWS) {
      logWhenCommitted(options, {
        ...baseEntry(model, `${action}_TRUNCATED`),
        note: `More than ${MAX_ROWS} rows matched; only the first ${MAX_ROWS} were logged.`,
      });
    }
  };

  sequelize.addHook("beforeUpdate", "changeLog", beforeInstanceUpdate);
  sequelize.addHook("afterUpdate", "changeLog", afterInstanceChange);
  sequelize.addHook("beforeDestroy", "changeLog", beforeInstanceDestroy);
  sequelize.addHook("afterDestroy", "changeLog", afterInstanceChange);
  sequelize.addHook("beforeBulkUpdate", "changeLog", beforeBulkUpdate);
  sequelize.addHook("afterBulkUpdate", "changeLog", afterBulkUpdate);
  sequelize.addHook("beforeBulkDestroy", "changeLog", beforeBulkDestroy);
  sequelize.addHook("afterBulkDestroy", "changeLog", afterBulkDestroy);
};

module.exports = { registerChangeLogHooks };
