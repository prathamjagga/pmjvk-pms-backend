"use strict";

const fs = require("fs");
const path = require("path");
const { writeEntry, redact, dateParts } = require("./dailyLog");
const { currentActor } = require("./requestContext");

// Records the earlier value of every row changed or deleted through Sequelize, in the
// dataChangeLogs table, so a change can be looked up and reverted later.
//
// Each row holds: table, primary key, `before` (old values) and `after` (new values),
// plus the requestId (same id as in the logs/api-YYYY-MM-DD.txt entry), user, URL and IP.
//
// Covers instance.save()/instance.update()/instance.destroy() and Model.update()/Model.destroy().
// Not covered: raw SQL (sequelize.query), upsert(), bulkCreate({ updateOnDuplicate }).

const ENABLED = process.env.CHANGE_LOG_ENABLED !== "false";
// Bulk statements touching more rows than this log only the first N rows' old values.
const MAX_ROWS = Number.parseInt(process.env.CHANGE_LOG_MAX_ROWS || "1000", 10);

// Tables that are themselves logs or short-lived session data — not worth tracking.
const SKIP_MODELS = new Set(
  (process.env.CHANGE_LOG_SKIP_MODELS || "dataChangeLog,auditLog,tpqcAuditLogs,captchas,revokedTokens")
    .split(",").map((s) => s.trim()).filter(Boolean)
);

const IGNORED_FIELDS = new Set(["updatedAt", "updated_at"]);

const shouldTrack = (model) => ENABLED && model && !SKIP_MODELS.has(model.name);

const pkOf = (model, row) => {
  const pk = {};
  for (const key of model.primaryKeyAttributes) pk[key] = row[key];
  return pk;
};

const sameValue = (a, b) => {
  if (a instanceof Date || b instanceof Date) return new Date(a).getTime() === new Date(b).getTime();
  if (a !== null && b !== null && typeof a === "object") return JSON.stringify(a) === JSON.stringify(b);
  // DECIMAL columns come back as strings: "10.00" vs 10
  if (a !== null && b !== null && a !== undefined && b !== undefined && !Number.isNaN(Number(a)) && !Number.isNaN(Number(b)) && a !== "" && b !== "") {
    return Number(a) === Number(b);
  }
  return a === b;
};

// ---- background writer ----
// Entries are queued in memory and inserted into dataChangeLogs in batches by a timer, so the
// API request never waits for the log insert. If the DB insert fails (or the queue overflows)
// the entries go to logs/changes-fallback-YYYY-MM-DD.txt instead, so nothing is lost.

const FLUSH_INTERVAL_MS = Number.parseInt(process.env.CHANGE_LOG_FLUSH_MS || "2000", 10);
const BATCH_SIZE = 500;
const MAX_QUEUE = 50000;
const queue = [];
let flushTimer = null;
let flushing = false;

const toRow = (entry) => {
  const user = entry.user;
  let actorType = "user";
  if (user === "system" || user === "anonymous" || user === "service-key") actorType = user;
  return {
    action: entry.action,
    tableName: String(entry.table),
    modelName: entry.model,
    primaryKey: entry.primaryKey ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    note: entry.note ?? null,
    requestId: entry.requestId,
    userId: actorType === "user" && user.userId != null ? String(user.userId) : null,
    username: actorType === "user" ? user.phoneNumber ?? null : null,
    actorType,
    method: entry.method,
    url: entry.url ? String(entry.url).slice(0, 500) : null,
    ip: entry.ip ? String(entry.ip).slice(0, 45) : null,
    changedAt: entry.changedAt,
  };
};

const writeToFallbackFile = (rows) => {
  for (const row of rows) {
    try { writeEntry("changes-fallback", row, row.changedAt); } catch { /* nothing else to do */ }
  }
};

const flush = async () => {
  flushTimer = null;
  if (flushing || !queue.length) return;
  flushing = true;
  try {
    const db = require("../models");
    while (queue.length) {
      const batch = queue.splice(0, BATCH_SIZE);
      try {
        await db.dataChangeLog.bulkCreate(batch, { hooks: false, logging: false, validate: false });
      } catch (err) {
        console.error("[CHANGE LOG] DB insert failed, writing to fallback file:", err.message);
        writeToFallbackFile(batch);
      }
    }
  } finally {
    flushing = false;
  }
};

const scheduleFlush = () => {
  if (flushTimer) return;
  flushTimer = setTimeout(() => { flush().catch(() => {}); }, FLUSH_INTERVAL_MS);
  flushTimer.unref?.(); // never keep the process alive just for this
};

const enqueue = (entry) => {
  const row = toRow({ ...entry, changedAt: entry.changedAt || new Date() });
  if (queue.length >= MAX_QUEUE) {
    writeToFallbackFile([row]);
    return;
  }
  queue.push(row);
  if (queue.length >= BATCH_SIZE) setImmediate(() => flush().catch(() => {}));
  else scheduleFlush();
};

// On stop (deploy / restart / Ctrl+C), save what is still queued to the fallback file
// synchronously, then exit just as Node's default signal handling would.
const SIGNAL_EXIT_CODES = { SIGINT: 130, SIGTERM: 143 };
for (const signal of Object.keys(SIGNAL_EXIT_CODES)) {
  process.once(signal, () => {
    const pending = queue.splice(0);
    if (pending.length) {
      try {
        const { day } = dateParts(new Date());
        const file = path.join(__dirname, "../logs", `changes-fallback-${day}.txt`);
        fs.appendFileSync(file, pending.map((row) => JSON.stringify(row)).join("\n") + "\n");
      } catch { /* exiting anyway */ }
    }
    process.exit(SIGNAL_EXIT_CODES[signal]);
  });
}

// Logs only once the change is really in the DB: after commit when inside a transaction.
const logWhenCommitted = (options, entry) => {
  const changedAt = new Date();
  const write = () => {
    try { enqueue({ ...entry, changedAt }); } catch (err) { console.error("[CHANGE LOG] queue failed:", err.message); }
  };
  if (options?.transaction?.afterCommit) options.transaction.afterCommit(write);
  else write();
};

const baseEntry = (model, action) => ({
  action,
  table: model.getTableName?.().tableName || model.getTableName?.() || model.name,
  model: model.name,
  ...currentActor(),
});

// ---- instance-level: instance.save() / instance.update() / instance.destroy() ----

// Old values are captured in the before-hook (they are gone after the save) and written in the
// after-hook, so a save that fails is never logged. Keyed by instance because Model.update
// with individualHooks shares one options object across many rows.
const pending = new WeakMap();

const beforeInstanceUpdate = (instance) => {
  const model = instance.constructor;
  if (!shouldTrack(model)) return;
  const changed = (instance.changed() || []).filter((f) => !IGNORED_FIELDS.has(f));
  const before = {};
  const after = {};
  for (const field of changed) {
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

const fetchRowsBefore = async (model, options, fields) => {
  const attributes = fields
    ? [...new Set([...model.primaryKeyAttributes, ...fields])].filter((a) => model.rawAttributes[a])
    : undefined;
  const rows = await model.findAll({
    where: options.where,
    attributes,
    transaction: options.transaction,
    paranoid: options.paranoid,
    limit: MAX_ROWS + 1,
    raw: true,
    logging: false,
  });
  return rows;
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
  if (!rows || !rows.length) return;
  const model = options.model;
  const newValues = options.attributes || {};
  const truncated = rows.length > MAX_ROWS;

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
  if (truncated) {
    logWhenCommitted(options, {
      ...baseEntry(model, "UPDATE_TRUNCATED"),
      note: `More than ${MAX_ROWS} rows matched; only the first ${MAX_ROWS} were logged.`,
      where: redact(JSON.parse(JSON.stringify(options.where || {}))),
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
  if (!rows || !rows.length) return;
  const model = options.model;
  const action = model.options.paranoid && !options.force ? "SOFT_DELETE" : "DELETE";
  for (const row of rows.slice(0, MAX_ROWS)) {
    logWhenCommitted(options, {
      ...baseEntry(model, action),
      primaryKey: pkOf(model, row),
      before: redact(row),
    });
  }
  if (rows.length > MAX_ROWS) {
    logWhenCommitted(options, {
      ...baseEntry(model, `${action}_TRUNCATED`),
      note: `More than ${MAX_ROWS} rows matched; only the first ${MAX_ROWS} were logged.`,
    });
  }
};

const registerChangeLogHooks = (sequelize) => {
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
