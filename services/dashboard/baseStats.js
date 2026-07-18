"use strict";

const db = require("../../models");
const { buildPmjvkOrmFilters, getApprovedRefStatusInclude, buildNigraniGeotaggedUnitSql, buildNigraniNonGeotaggedUnitSql, buildUnitDetailsInclude, buildPmjvkProjectExclusionHaving, buildNigraniProjectExclusionHaving } = require("./filterUtils");

const toInt = (value) => Math.round(Number(value) || 0);

// Distribute legacy drop as whole units across projects (no fractional droppedUnits).
const distributeLegacyDrop = (groupProjects, legacyDrop) => {
  const targetDrop = toInt(legacyDrop);
  const totalNUnits = groupProjects.reduce((sum, p) => sum + toInt(p.nUnits), 0);

  if (totalNUnits <= 0 || targetDrop <= 0) {
    for (const p of groupProjects) {
      p.droppedUnits = 0;
      p.droppedUnitsNumber = 0;
    }
    return;
  }

  const shares = groupProjects.map((p) => {
    const nUnits = toInt(p.nUnits);
    const exact = targetDrop * (nUnits / totalNUnits);
    const floor = Math.floor(exact);
    return { p, nUnits, floor, remainder: exact - floor };
  });

  let remaining = targetDrop - shares.reduce((sum, row) => sum + row.floor, 0);
  shares.sort((a, b) => b.remainder - a.remainder || b.nUnits - a.nUnits);

  for (let i = 0; i < shares.length && remaining > 0; i++) {
    shares[i].floor += 1;
    remaining -= 1;
  }

  if (remaining > 0) {
    shares.sort((a, b) => (b.nUnits - b.floor) - (a.nUnits - a.floor));
    for (let i = 0; i < shares.length && remaining > 0; i++) {
      const room = shares[i].nUnits - shares[i].floor;
      if (room <= 0) continue;
      const take = Math.min(room, remaining);
      shares[i].floor += take;
      remaining -= take;
    }
  }

  for (const { p, nUnits, floor } of shares) {
    const dropped = Math.min(nUnits, floor);
    p.droppedUnits = dropped;
    p.droppedUnitsNumber = dropped;
  }
};

/** Dedupe identical in-flight base-stats loads (dashboard fires many endpoints at once). */
const pmjvkBaseStatsInflight = new Map();
const PMJVK_BASE_STATS_INFLIGHT_TTL_MS = 15000;

const stableStringify = (value) => {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  return `{${Object.keys(value)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
    .join(",")}}`;
};

const FIELD_OFFICER_ASSIGNED_SUM = db.Sequelize.fn(
  "SUM",
  db.Sequelize.literal(`
    CASE WHEN "unitDetails"."Id" IN (
      SELECT up."projectId"
      FROM "userProjects" AS up
      INNER JOIN "users" AS u ON u."Id" = up."userId"
      INNER JOIN "roles" AS r ON r."Id" = u."roleId"
      WHERE r."name" = 'Field Officer'
        AND up."isActive" = true
    ) THEN 1 ELSE 0 END
  `)
);

const loadPmjvkBaseStatsData = async (filters = {}, options = {}) => {
  const projectWhere = await buildPmjvkOrmFilters(filters);
  const unitDetailsInclude = buildUnitDetailsInclude(filters);
  const includeFieldOfficer =
    options.includeFieldOfficer === true || options.isGeotaggedBreakdown === true;

  const attributes = [
    "Id",
    "nUnits",
    "droppedUnitsNumber",
    "stateId",
    "districtId",
    "yearApproval",
    "sectorId",
    "projectName",
    "legacyId",
    "msdpItemsName",
    "refSubItemsName",
    "pqProjectTypeId",
    "blockTownName",
    "districtName",
    "stateName",
    [db.Sequelize.col("financialDetails.totalProjectCost"), "totalProjectCost"],
    [db.Sequelize.col("financialDetails.central_share_bill"), "centralShareBill"],
    [db.Sequelize.col("financialDetails.state_share_bill"), "stateShareBill"],
    [db.Sequelize.col("financialDetails.total_billed_amount"), "totalBilledAmount"],
    [db.Sequelize.col("financialDetails.centralSupport"), "centralSupport"],
    [db.Sequelize.col("financialDetails.stateSupport"), "stateSupport"],
    [db.Sequelize.col("financialDetails.totalCentralUcReceived"), "totalCentralUcReceived"],
    [db.Sequelize.col("financialDetails.totalStateUcReceived"), "totalStateUcReceived"],
    [db.Sequelize.col("financialDetails.total_uc_pending"), "totalUcPending"],
    [db.Sequelize.col("financialDetails.total_central_release"), "totalCentralRelease"],
    [db.Sequelize.col("financialDetails.total_state_release"), "totalStateRelease"],
    [db.Sequelize.col("financialDetails.total_central_expenditure"), "totalCentralExpenditure"],
    [db.Sequelize.col("pqProjectType.name"), "pqProjectTypeName"],
    [db.Sequelize.col("sector.name"), "sectorName"],
    [db.Sequelize.col("approvalFinancialYear.startYear"), "approvalFyStartYear"],
    [db.Sequelize.col("approvalFinancialYear.value"), "approvalFyValue"],
    [db.Sequelize.fn("MAX", db.Sequelize.col("unitDetails.organization")), "organization"],
    [db.Sequelize.fn("SUM", db.Sequelize.literal('COALESCE("unitDetails"."noOfUnitsCompleted", 0) + COALESCE("unitDetails"."noOfUnitsCompletedNotFunctional", 0) + COALESCE("unitDetails"."noOfUnitsFunctional", 0)')), "unitsCompleted"],
    [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsWorkInProgress")), "wipUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsNotStarted")), "notStartedUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsTobedropped")), "tbdUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.droppedUnit")), "droppedUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.literal('CASE WHEN "unitDetails".lat IS NOT NULL AND "unitDetails".lng IS NOT NULL AND COALESCE("unitDetails"."droppedUnit", 0) = 0 THEN 1 ELSE 0 END')), "geotaggedUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.literal('CASE WHEN ("unitDetails".lat IS NULL OR "unitDetails".lng IS NULL) AND COALESCE("unitDetails"."droppedUnit", 0) = 0 THEN 1 ELSE 0 END')), "nonGeotaggedUnits"],
  ];

  if (includeFieldOfficer) {
    attributes.push([FIELD_OFFICER_ASSIGNED_SUM, "fieldOfficerAssigned"]);
  }

  const projects = await db.sequelize.transaction(async (transaction) => {
    // Default work_mem is 4MB — this join+agg OOMs nationwide (35k projects / 400k units).
    await db.sequelize.query("SET LOCAL work_mem = '256MB'", { transaction });
    await db.sequelize.query("SET LOCAL hash_mem_multiplier = 2.0", { transaction }).catch(() => {});

    return db.projects.findAll({
      attributes,
      include: [
        getApprovedRefStatusInclude(),
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
          attributes: [],
          required: false,
        },
        {
          model: db.pqProjectTypes,
          as: "pqProjectType",
          attributes: [],
          required: false,
        },
        {
          model: db.sectors,
          as: "sector",
          attributes: [],
          required: false,
        },
        {
          model: db.financialYears,
          as: "approvalFinancialYear",
          attributes: [],
          required: false,
        },
        unitDetailsInclude,
      ],
      where: projectWhere,
      group: [
        "projects.Id",
        "refStatus.Id",
        "financialDetails.Id",
        "pqProjectType.Id",
        "sector.Id",
        "approvalFinancialYear.Id",
      ],
      ...(options.isGeotaggedBreakdown
        ? { having: buildPmjvkProjectExclusionHaving(filters) }
        : {}),
      subQuery: false,
      raw: true,
      transaction,
    });
  });

  for (const p of projects) {
    p.unitDroppedUnits = toInt(p.droppedUnits);
    if (!includeFieldOfficer) p.fieldOfficerAssigned = 0;
  }

  const [legacyStates, legacyCentrals] = await Promise.all([
    db.physicalProgressTill01052025.findAll({ raw: true }),
    db.physicalProgressCentralTill01052025.findAll({ raw: true }),
  ]);

  const legacyStateDrop = {};
  for (const row of legacyStates) {
    const key = `${row.state_code}_${row.year_approval}`;
    legacyStateDrop[key] = parseFloat(row.droped_unit || 0) + parseFloat(row.new_drop || 0);
  }

  const legacyCentralDrop = {};
  for (const row of legacyCentrals) {
    const key = `${row.organization ? row.organization.trim() : ""}_${row.year_approval}`;
    legacyCentralDrop[key] = parseFloat(row.droped_unit || 0) + parseFloat(row.new_drop || 0);
  }

  const centralGroups = {};
  const stateGroups = {};
  const noLegacyDropProjects = [];

  for (const p of projects) {
    const isCentral = p.organization && !["state", "State", "STATE"].includes(p.organization.trim());
    if (isCentral) {
      const keyOY = `${p.organization.trim()}_${p.yearApproval}`;
      if (legacyCentralDrop[keyOY] !== undefined) {
        if (!centralGroups[keyOY]) centralGroups[keyOY] = [];
        centralGroups[keyOY].push(p);
      } else {
        noLegacyDropProjects.push(p);
      }
      continue;
    }

    const keySY = `${p.stateId}_${p.yearApproval}`;
    if (legacyStateDrop[keySY] !== undefined) {
      if (!stateGroups[keySY]) stateGroups[keySY] = [];
      stateGroups[keySY].push(p);
    } else {
      noLegacyDropProjects.push(p);
    }
  }

  for (const [key, group] of Object.entries(centralGroups)) {
    distributeLegacyDrop(group, legacyCentralDrop[key]);
  }
  for (const [key, group] of Object.entries(stateGroups)) {
    distributeLegacyDrop(group, legacyStateDrop[key]);
  }
  for (const p of noLegacyDropProjects) {
    const dropped = Math.min(toInt(p.nUnits), toInt(p.droppedUnits));
    p.droppedUnits = dropped;
    p.droppedUnitsNumber = dropped;
  }

  for (const p of projects) {
    const geotag = toInt(p.geotaggedUnits);
    p.geotaggedUnits = geotag;
    p.nonGeotaggedUnits = Math.max(0, toInt(p.nUnits) - p.droppedUnits - geotag);
    p.fieldOfficerAssigned = toInt(p.fieldOfficerAssigned);
    p.unitsCompleted = toInt(p.unitsCompleted);
    p.wipUnits = toInt(p.wipUnits);
    p.notStartedUnits = toInt(p.notStartedUnits);
    p.tbdUnits = toInt(p.tbdUnits);
  }

  return projects;
};

const getPmjvkBaseStatsData = async (filters = {}, options = {}) => {
  const cacheKey = stableStringify({ f: filters, o: options });
  const existing = pmjvkBaseStatsInflight.get(cacheKey);
  if (existing) return existing;

  const pending = loadPmjvkBaseStatsData(filters, options).finally(() => {
    setTimeout(() => {
      if (pmjvkBaseStatsInflight.get(cacheKey) === pending) {
        pmjvkBaseStatsInflight.delete(cacheKey);
      }
    }, PMJVK_BASE_STATS_INFLIGHT_TTL_MS);
  });

  pmjvkBaseStatsInflight.set(cacheKey, pending);
  return pending;
};

const getNigraniBaseStatsData = async (filters = {}) => {
  const projectWhere = await buildPmjvkOrmFilters(filters);
  const activeUnit = '("unitDetails"."isDeleted" IS NULL OR "unitDetails"."isDeleted" = \'0\')';
  const geotaggedUnit = buildNigraniGeotaggedUnitSql(activeUnit);
  const nonGeotaggedUnit = buildNigraniNonGeotaggedUnitSql(activeUnit);
  const nigraniCompletedUnit = '(COALESCE("unitDetails"."noOfUnitsCompleted", 0) + COALESCE("unitDetails"."noOfUnitsCompletedNotFunctional", 0) + COALESCE("unitDetails"."noOfUnitsFunctional", 0)) > 0';

  return db.sequelize.transaction(async (transaction) => {
    await db.sequelize.query("SET LOCAL work_mem = '128MB'", { transaction });

    const projects = await db.projects.findAll({
      attributes: [
        "Id",
        "nUnits",
        "stateId",
        "districtId",
        "yearApproval",
        "sectorId",
        "projectName",
        "legacyId",
        "msdpItemsName",
        "refSubItemsName",
        "pqProjectTypeId",
        "blockTownName",
        "districtName",
        "stateName",
        [db.Sequelize.col("financialDetails.totalProjectCost"), "totalProjectCost"],
        [db.Sequelize.col("financialDetails.central_share_bill"), "centralShareBill"],
        [db.Sequelize.col("financialDetails.state_share_bill"), "stateShareBill"],
        [db.Sequelize.col("financialDetails.total_billed_amount"), "totalBilledAmount"],
        [db.Sequelize.col("financialDetails.centralSupport"), "centralSupport"],
        [db.Sequelize.col("financialDetails.stateSupport"), "stateSupport"],
        [db.Sequelize.col("financialDetails.totalCentralUcReceived"), "totalCentralUcReceived"],
        [db.Sequelize.col("financialDetails.totalStateUcReceived"), "totalStateUcReceived"],
        [db.Sequelize.col("financialDetails.total_uc_pending"), "totalUcPending"],
        [db.Sequelize.col("financialDetails.total_central_release"), "totalCentralRelease"],
        [db.Sequelize.col("financialDetails.total_state_release"), "totalStateRelease"],
        [db.Sequelize.col("financialDetails.total_central_expenditure"), "totalCentralExpenditure"],
        [db.Sequelize.col("pqProjectType.name"), "pqProjectTypeName"],
        [db.Sequelize.col("sector.name"), "sectorName"],
        [db.Sequelize.col("approvalFinancialYear.startYear"), "approvalFyStartYear"],
        [db.Sequelize.col("approvalFinancialYear.value"), "approvalFyValue"],
        [db.Sequelize.fn("MAX", db.Sequelize.col("unitDetails.organization")), "organization"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(
          `CASE WHEN ${geotaggedUnit} THEN 1 ELSE 0 END`
        )), "geotaggedUnits"],

        [db.Sequelize.fn("SUM", db.Sequelize.literal(
          `CASE WHEN ${nonGeotaggedUnit} THEN 1 ELSE 0 END`
        )), "nonGeotaggedUnits"],

        [db.Sequelize.fn("SUM", db.Sequelize.literal(
          'CASE WHEN ("unitDetails"."isDeleted" IS NULL OR "unitDetails"."isDeleted" = \'0\') THEN COALESCE("unitDetails"."droppedUnit", 0) ELSE 0 END'
        )), "droppedUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nigraniCompletedUnit} THEN 1 ELSE 0 END`)), "completedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal('CASE WHEN COALESCE("unitDetails"."noOfUnitsWorkInProgress", 0) > 0 THEN 1 ELSE 0 END')), "wipNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal('CASE WHEN COALESCE("unitDetails"."noOfUnitsNotStarted", 0) > 0 THEN 1 ELSE 0 END')), "notStartedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${geotaggedUnit} AND ${nigraniCompletedUnit} THEN 1 ELSE 0 END`)), "completedGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${geotaggedUnit} AND COALESCE("unitDetails"."noOfUnitsWorkInProgress", 0) > 0 THEN 1 ELSE 0 END`)), "wipGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${geotaggedUnit} AND COALESCE("unitDetails"."noOfUnitsNotStarted", 0) > 0 THEN 1 ELSE 0 END`)), "notStartedGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nonGeotaggedUnit} AND ${nigraniCompletedUnit} THEN 1 ELSE 0 END`)), "completedNonGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nonGeotaggedUnit} AND COALESCE("unitDetails"."noOfUnitsWorkInProgress", 0) > 0 THEN 1 ELSE 0 END`)), "wipNonGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nonGeotaggedUnit} AND COALESCE("unitDetails"."noOfUnitsNotStarted", 0) > 0 THEN 1 ELSE 0 END`)), "notStartedNonGeotaggedNigraniUnits"],
        [db.Sequelize.fn("COUNT", db.Sequelize.col("unitDetails.Id")), "totalNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal('COALESCE("unitDetails"."noOfUnitsCompleted", 0) + COALESCE("unitDetails"."noOfUnitsCompletedNotFunctional", 0) + COALESCE("unitDetails"."noOfUnitsFunctional", 0)')), "unitsCompleted"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`
        CASE WHEN EXISTS (
          SELECT 1
          FROM "userProjects" AS up
          INNER JOIN "users" AS u ON u."Id" = up."userId"
          INNER JOIN "roles" AS r ON r."Id" = u."roleId"
          WHERE up."projectId" = "unitDetails"."Id"
            AND r."name" = 'Field Officer'
            AND up."isActive" = true
        ) THEN 1 ELSE 0 END
      `)), "fieldOfficerAssigned"]
      ],
      include: [
        getApprovedRefStatusInclude(),
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
          attributes: [],
          required: false,
        },
        {
          model: db.pqProjectTypes,
          as: "pqProjectType",
          attributes: [],
          required: false,
        },
        {
          model: db.sectors,
          as: "sector",
          attributes: [],
          required: false,
        },
        {
          model: db.financialYears,
          as: "approvalFinancialYear",
          attributes: [],
          required: false
        },
        buildUnitDetailsInclude(filters),
      ],
      where: projectWhere,
      group: [
        "projects.Id",
        "refStatus.Id",
        "financialDetails.Id",
        "pqProjectType.Id",
        "sector.Id",
        "approvalFinancialYear.Id"
      ],
      having: buildNigraniProjectExclusionHaving(filters),
      subQuery: false,
      raw: true,
      transaction,
    });

    return projects;
  });
};

/**
 * Counts Nigrani-sourced geo-tagged units WITHOUT the dashboard project-eligibility
 * filter, so the "Geo-Tagged" number reflects every synced Nigrani unit (matches the
 * source Nigrani app), while totals/non-geo stay scoped to eligible projects.
 * Returns { overall, byStateId, byDistrictId }.
 */
const getNigraniGeoCounts = async (filters = {}) => {
  const { stateId, districtId, year, yearFrom, yearUpTo, organization } = filters;

  const conditions = [
    `(p."isDeleted" IS NULL OR p."isDeleted" = '0')`,
    `(ud."isDeleted" IS NULL OR ud."isDeleted" = '0')`,
    `COALESCE(ud."droppedUnit", 0) = 0`,
    `ud.lat IS NOT NULL AND ud.lng IS NOT NULL`,
    `(
      COALESCE(ud."isNigrani", 0) = 1
      OR COALESCE(ud."isGeotagged", 0) = 1
      OR EXISTS (
        SELECT 1 FROM attachments a
        WHERE a."entityId" = ud."Id"
          AND a."entityType" = 'PROJECT_UNIT_IMAGE'
          AND a."attachmentType" = 'image'
      )
    )`,
  ];

  const replacements = {};
  if (stateId) {
    conditions.push(`p."stateId" = :stateId`);
    replacements.stateId = stateId;
  }
  if (districtId) {
    conditions.push(`p."districtId" = :districtId`);
    replacements.districtId = districtId;
  }
  if (organization !== undefined && organization !== null && String(organization).trim() !== "") {
    conditions.push(`ud."organization" = :organization`);
    replacements.organization = String(organization).trim();
  }

  if (year && year !== "All") {
    const fy = await db.financialYears.findOne({
      where: {
        [db.Sequelize.Op.or]: [
          { startYear: parseInt(year, 10) || 0 },
          { value: year },
        ],
      },
      raw: true,
    });
    if (fy?.Id) {
      conditions.push(`p."yearApproval" = :yearApproval`);
      replacements.yearApproval = fy.Id;
    } else {
      conditions.push(`p."yearApproval" = :yearApproval`);
      replacements.yearApproval = year;
    }
  } else {
    const yearIds = [];
    if (yearFrom) {
      const fromYears = await db.financialYears.findAll({
        where: { value: { [db.Sequelize.Op.gte]: yearFrom } },
        attributes: ["Id"],
        raw: true,
      });
      yearIds.push(...fromYears.map((f) => f.Id));
    }
    if (yearUpTo) {
      const upToYears = await db.financialYears.findAll({
        where: { value: { [db.Sequelize.Op.lte]: yearUpTo } },
        attributes: ["Id"],
        raw: true,
      });
      const upToSet = new Set(upToYears.map((f) => f.Id));
      if (yearFrom) {
        // intersection when both bounds present
        const intersected = yearIds.filter((id) => upToSet.has(id));
        yearIds.length = 0;
        yearIds.push(...intersected);
      } else {
        yearIds.push(...upToYears.map((f) => f.Id));
      }
    }
    if (yearFrom || yearUpTo) {
      if (yearIds.length === 0) {
        return { overall: 0, byStateId: new Map(), byDistrictId: new Map() };
      }
      conditions.push(`p."yearApproval" IN (:yearApprovalIds)`);
      replacements.yearApprovalIds = yearIds;
    }
  }

  const rows = await db.sequelize.query(
    `SELECT p."stateId" AS "stateId", p."districtId" AS "districtId",
            COUNT(DISTINCT ud."Id")::int AS cnt
     FROM projects p
     INNER JOIN "projectUnitDetails" ud ON ud."projectId" = p."Id"
     WHERE ${conditions.join(" AND ")}
     GROUP BY p."stateId", p."districtId"`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const byStateId = new Map();
  const byDistrictId = new Map();
  let overall = 0;

  for (const row of rows) {
    const cnt = Number(row.cnt) || 0;
    overall += cnt;
    if (row.stateId != null) {
      const key = String(row.stateId);
      byStateId.set(key, (byStateId.get(key) || 0) + cnt);
    }
    if (row.districtId != null) {
      const key = String(row.districtId);
      byDistrictId.set(key, (byDistrictId.get(key) || 0) + cnt);
    }
  }

  return { overall, byStateId, byDistrictId };
};

/**
 * Scale a set of whole-number parts (e.g. completed/wip/notStarted unit counts) so they
 * sum to exactly targetSum, using largest-remainder rounding — keeps every value a whole
 * unit (no fractional "0.29 completed units") instead of naive proportional multiplication.
 */
const scaleWholeNumbersToSum = (parts, targetSum) => {
  const total = parts.reduce((sum, v) => sum + (Number(v) || 0), 0);
  const target = Math.round(Number(targetSum) || 0);

  if (total <= 0 || target <= 0) return parts.map(() => 0);

  const rows = parts.map((v, i) => {
    const exact = target * ((Number(v) || 0) / total);
    const floor = Math.floor(exact);
    return { i, floor, remainder: exact - floor };
  });

  let remaining = target - rows.reduce((sum, r) => sum + r.floor, 0);
  const byRemainder = [...rows].sort((a, b) => b.remainder - a.remainder);
  for (let k = 0; k < byRemainder.length && remaining > 0; k++) {
    byRemainder[k].floor += 1;
    remaining -= 1;
  }

  const result = new Array(parts.length);
  for (const r of rows) result[r.i] = r.floor;
  return result;
};

/**
 * Resolve filters.year / yearFrom / yearUpTo into the matching financialYears.Id list,
 * mirroring buildPmjvkOrmFilters' year resolution so legacy-table queries stay in sync
 * with the isMsdp/year filtering applied to current projects. Returns null for "no
 * restriction" (all years), or an array (possibly empty, meaning "no years match").
 */
const resolveYearApprovalIds = async (filters = {}) => {
  const { year, yearFrom, yearUpTo } = filters;

  if (year && year !== "All") {
    const fy = await db.financialYears.findOne({
      where: {
        [db.Sequelize.Op.or]: [
          { startYear: parseInt(year, 10) || 0 },
          { value: year },
        ],
      },
      raw: true,
    });
    return [fy ? fy.Id : year];
  }

  if (!yearFrom && !yearUpTo) return null;

  const yearConds = [];
  if (yearFrom) yearConds.push({ value: { [db.Sequelize.Op.gte]: yearFrom } });
  if (yearUpTo) yearConds.push({ value: { [db.Sequelize.Op.lte]: yearUpTo } });

  const fyears = await db.financialYears.findAll({
    where: yearConds.length > 1 ? { [db.Sequelize.Op.and]: yearConds } : yearConds[0],
    attributes: ["Id"],
    raw: true,
  });
  return fyears.map((f) => f.Id);
};

/** Raw totals from the pre-migration snapshot table, grouped by state_code. */
const getLegacyTotalsByState = async (yearApprovalIds = null) => {
  if (Array.isArray(yearApprovalIds) && yearApprovalIds.length === 0) return {};

  const conditions = [];
  const replacements = {};
  if (yearApprovalIds) {
    conditions.push(`"year_approval" IN (:yearApprovalIds)`);
    replacements.yearApprovalIds = yearApprovalIds;
  }
  const whereSql = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = await db.sequelize.query(
    `SELECT
       "state_code" AS "stateCode",
       SUM(CAST(COALESCE(units_number, '0') AS INTEGER)) AS "totalLegacyUnits",
       SUM(CAST(COALESCE(droped_unit, '0') AS INTEGER) + CAST(COALESCE(new_drop, '0') AS INTEGER)) AS "totalLegacyDrops"
     FROM "physical_progress_till_01052025"
     ${whereSql}
     GROUP BY "state_code"`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const byState = {};
  for (const row of rows) {
    const totalLegacyUnits = Number(row.totalLegacyUnits || 0);
    const totalLegacyDrops = Number(row.totalLegacyDrops || 0);
    byState[row.stateCode] = {
      totalLegacyUnits,
      totalLegacyDrops,
      netLegacyActiveUnits: totalLegacyUnits - totalLegacyDrops,
    };
  }
  return byState;
};

/** Same totals as getLegacyTotalsByState, scoped to one state (matches the single-state raw SQL). */
const getLegacyTotalsForState = async (stateId, yearApprovalIds = null) => {
  const empty = { totalLegacyUnits: 0, totalLegacyDrops: 0, netLegacyActiveUnits: 0 };
  if (Array.isArray(yearApprovalIds) && yearApprovalIds.length === 0) return empty;

  const conditions = [`"state_code" = :stateId`];
  const replacements = { stateId };
  if (yearApprovalIds) {
    conditions.push(`"year_approval" IN (:yearApprovalIds)`);
    replacements.yearApprovalIds = yearApprovalIds;
  }

  const rows = await db.sequelize.query(
    `SELECT
       SUM(CAST(COALESCE(units_number, '0') AS INTEGER)) AS "totalLegacyUnits",
       SUM(CAST(COALESCE(droped_unit, '0') AS INTEGER) + CAST(COALESCE(new_drop, '0') AS INTEGER)) AS "totalLegacyDrops"
     FROM "physical_progress_till_01052025"
     WHERE ${conditions.join(" AND ")}`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const totalLegacyUnits = Number(rows[0]?.totalLegacyUnits || 0);
  const totalLegacyDrops = Number(rows[0]?.totalLegacyDrops || 0);
  return {
    totalLegacyUnits,
    totalLegacyDrops,
    netLegacyActiveUnits: totalLegacyUnits - totalLegacyDrops,
  };
};

const getStatusAndScale = (p, statusFilter) => {
  const nUnits = parseFloat(p.nUnits || 0);
  const unitsCompleted = parseFloat(p.unitsCompleted || 0);
  const droppedUnits = parseFloat(p.droppedUnits || 0);
  const wipUnits = parseFloat(p.wipUnits || 0);
  const notStartedUnits = parseFloat(p.notStartedUnits || 0);
  const tbdUnits = parseFloat(p.tbdUnits || 0);

  const isComplete = (nUnits === (unitsCompleted + droppedUnits));
  const physicalStatus = isComplete ? 'Complete' : 'Not Complete';

  const effectiveUnits = nUnits - droppedUnits;

  // Calculate the incomplete components exactly matching the legacy dashboard loops
  let wipUnitsMatched = 0;
  if (physicalStatus === 'Not Complete' && wipUnits > 0) {
    wipUnitsMatched = wipUnits;
  }
  let notStartedUnitsMatched = 0;
  if (physicalStatus === 'Not Complete' && wipUnits === 0 && unitsCompleted === 0 && tbdUnits === 0 && notStartedUnits > 0) {
    notStartedUnitsMatched = notStartedUnits;
  }
  let tbdUnitsMatched = 0;
  if (physicalStatus === 'Not Complete' && wipUnits === 0 && unitsCompleted === 0 && tbdUnits > 0) {
    tbdUnitsMatched = tbdUnits;
  }

  const projectCompletedUnits = Math.max(0, effectiveUnits - wipUnitsMatched - notStartedUnitsMatched - tbdUnitsMatched);

  let matchesFilter = true;
  let statusUnits = effectiveUnits;
  let scale = 1.0;

  if (statusFilter && statusFilter !== 'All') {
    if (statusFilter === 'Completed') {
      matchesFilter = (projectCompletedUnits > 0);
      statusUnits = projectCompletedUnits;
      scale = effectiveUnits > 0 ? (projectCompletedUnits / effectiveUnits) : 0;
    } else if (statusFilter === 'WIP') {
      matchesFilter = (physicalStatus === 'Not Complete' && wipUnits > 0);
      statusUnits = wipUnits;
      scale = effectiveUnits > 0 ? (wipUnits / effectiveUnits) : 0;
    } else if (statusFilter === 'Not Started') {
      matchesFilter = (physicalStatus === 'Not Complete' && unitsCompleted === 0 && wipUnits === 0 && notStartedUnits > 0);
      statusUnits = notStartedUnits;
      scale = effectiveUnits > 0 ? (notStartedUnits / effectiveUnits) : 0;
    } else if (statusFilter === 'TBD') {
      matchesFilter = (physicalStatus === 'Not Complete' && unitsCompleted === 0 && wipUnits === 0 && tbdUnits > 0);
      statusUnits = tbdUnits;
      scale = effectiveUnits > 0 ? (tbdUnits / effectiveUnits) : 0;
    } else if (statusFilter === 'Overdue') {
      matchesFilter = false;
      statusUnits = 0;
      scale = 0;
    }
  }

  return { matchesFilter, statusUnits, scale };
};

module.exports = {
  getPmjvkBaseStatsData,
  getNigraniBaseStatsData,
  getNigraniGeoCounts,
  getStatusAndScale,
  resolveYearApprovalIds,
  scaleWholeNumbersToSum,
  getLegacyTotalsByState,
  getLegacyTotalsForState
};
