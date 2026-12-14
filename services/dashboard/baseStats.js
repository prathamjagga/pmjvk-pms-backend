"use strict";

const db = require("../../models");
const { buildPmjvkOrmFilters, applyNigraniApprovalYearRangeFilter, getApprovedRefStatusInclude, buildNigraniGeotaggedUnitSql, buildNigraniNonGeotaggedUnitSql, buildUnitDetailsInclude, buildNigraniUnitDetailsInclude, buildPmjvkProjectExclusionHaving, parseProjectCostFilter, shouldExcludeToBeDroppedUnits, buildNotToBeDroppedUnitSql, nigraniEffectiveStatusSql, nigraniUnitSql, nigraniGeotaggedSql } = require("./filterUtils");
const { D, toNumber, div, gt } = require("../../utils/decimalMath");
const { toDashboardProgressCounts } = require("../../utils/qprNonInfraProgress");
const toInt = (value) => Math.round(Number(value) || 0);

const financialNumeric = (field, alias) => [
  db.Sequelize.literal(`CAST("financialDetails"."${field}" AS NUMERIC)`),
  alias,
];

const applyQprNonInfraProgressCounts = async (projects) => {
  const projectIds = projects
    .filter((project) => String(project.infrastructureType || "").trim().toUpperCase() === "NON-INFRA")
    .map((project) => project.Id);
  if (!projectIds.length) return;

  const progressRows = await db.sequelize.query(
    `
      SELECT DISTINCT ON ("projectId")
        "projectId", "notStarted", "workStarted", "completed", "functional"
      FROM "qprNonInfraProgressHistory"
      WHERE "projectId" IN (:projectIds)
      ORDER BY "projectId", "updatedAt" DESC, "Id" DESC
    `,
    {
      replacements: { projectIds },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
  const latestProgressByProject = new Map(
    progressRows.map((progress) => [progress.projectId, progress])
  );

  for (const project of projects) {
    const progress = latestProgressByProject.get(project.Id);
    if (progress) {
      Object.assign(project, toDashboardProgressCounts(progress));
    }
  }
};

/** Dedupe identical in-flight base-stats loads (dashboard fires many endpoints at once). */
const pmjvkBaseStatsInflight = new Map();
const PMJVK_BASE_STATS_INFLIGHT_TTL_MS = 15000;
const invalidatePmjvkBaseStats = () => pmjvkBaseStatsInflight.clear();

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

/* UC "received" on the legacy portal is not just msdp_uc_certificate — it also includes
   approved PMJVK bills and PFMS SPARSH bills (the bill-based UC-reconciliation workflow that
   became the primary path for post-2018 projects). Ported from the legacy portal's
   getYearWiseCurrentPhysicalDashboardMinistry(): bill_central_share (status='3') from
   pmjvk_bills, and centerShareBill (status = 3) from pmjvkfms.fmsSparshBill.
   Both are stored in raw rupees; callers must divide by 100000 for Lakhs. */
const BILLS_CENTRAL_SHARE_RUPEES = db.Sequelize.literal(`(
  SELECT COALESCE(SUM(CAST(pb.bill_central_share AS NUMERIC)), 0)
  FROM pmjvk_bills pb
  WHERE pb.project_id = "projects"."Id" AND pb.status = '3'
)`);
const PFMS_CENTRAL_SHARE_RUPEES = db.Sequelize.literal(`(
  SELECT COALESCE(SUM(CAST(pf."centerShareBill" AS NUMERIC)), 0)
  FROM pmjvkfms."fmsSparshBill" pf
  WHERE pf."projectId" = "projects"."projectUniqueId" AND pf.status = 3
)`);
const CERT_UC_RECEIVED_LAKH = db.Sequelize.literal(`(
  SELECT COALESCE(SUM(CAST(cert.total_uc_received AS NUMERIC)), 0)
  FROM msdp_uc_certificate cert
  WHERE cert.pmjvk_uc_legacy_id = "projects"."legacyId" AND cert.is_deleted = 0
)`);

const loadPmjvkBaseStatsData = async (filters = {}, options = {}) => {
  const projectWhere = await buildPmjvkOrmFilters(filters);
  const unitDetailsInclude = buildUnitDetailsInclude(filters);
  const includeFieldOfficer =
    options.includeFieldOfficer === true || options.isGeotaggedBreakdown === true;
  const hasProjectCostFilter =
    parseProjectCostFilter(filters.minCost) !== null ||
    parseProjectCostFilter(filters.maxCost) !== null;
  const excludeTbd = shouldExcludeToBeDroppedUnits(filters);
  // With excludeToBeDroppedUnits, a to-be-dropped unit is not counted as geotagged either.
  const geotagTbdSql = excludeTbd ? ` AND ${buildNotToBeDroppedUnitSql(`"unitDetails"`)}` : "";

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
    "infrastructureType",
    "blockTownName",
    "districtName",
    "stateName",
    financialNumeric("totalProjectCost", "totalProjectCost"),
    financialNumeric("central_share_bill", "centralShareBill"),
    financialNumeric("state_share_bill", "stateShareBill"),
    financialNumeric("total_billed_amount", "totalBilledAmount"),
    financialNumeric("centralSupport", "centralSupport"),
    financialNumeric("stateSupport", "stateSupport"),
    financialNumeric("totalCentralUcReceived", "totalCentralUcReceived"),
    financialNumeric("totalStateUcReceived", "totalStateUcReceived"),
    financialNumeric("total_uc_pending", "totalUcPending"),
    [CERT_UC_RECEIVED_LAKH, "certUcReceivedLakh"],
    [BILLS_CENTRAL_SHARE_RUPEES, "billsCentralShareRupees"],
    [PFMS_CENTRAL_SHARE_RUPEES, "pfmsCentralShareRupees"],
    financialNumeric("total_central_release", "totalCentralRelease"),
    financialNumeric("total_state_release", "totalStateRelease"),
    financialNumeric("total_central_expenditure", "totalCentralExpenditure"),
    [db.Sequelize.col("pqProjectType.name"), "pqProjectTypeName"],
    [db.Sequelize.col("projectSubType.legacyId"), "refSubItemsLegacyId"],
    [db.Sequelize.col("sector.name"), "sectorName"],
    [db.Sequelize.col("approvalFinancialYear.startYear"), "approvalFyStartYear"],
    [db.Sequelize.col("approvalFinancialYear.value"), "approvalFyValue"],
    [db.Sequelize.fn("MAX", db.Sequelize.col("unitDetails.organization")), "organization"],
    // unitsCompleted includes Functional units; functionalUnits is the Functional part of it
    [db.Sequelize.fn("SUM", db.Sequelize.literal('COALESCE("unitDetails"."noOfUnitsCompleted", 0) + COALESCE("unitDetails"."noOfUnitsCompletedNotFunctional", 0) + COALESCE("unitDetails"."noOfUnitsFunctional", 0)')), "unitsCompleted"],
    [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsFunctional")), "functionalUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsWorkInProgress")), "wipUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsNotStarted")), "notStartedUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsTobedropped")), "tbdUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.droppedUnit")), "droppedUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN "unitDetails".lat IS NOT NULL AND "unitDetails".lng IS NOT NULL AND COALESCE("unitDetails"."droppedUnit", 0) = 0${geotagTbdSql} THEN 1 ELSE 0 END`)), "geotaggedUnits"],
    [db.Sequelize.fn("SUM", db.Sequelize.literal('CASE WHEN ("unitDetails".lat IS NULL OR "unitDetails".lng IS NULL) AND COALESCE("unitDetails"."droppedUnit", 0) = 0 THEN 1 ELSE 0 END')), "nonGeotaggedUnits"],
  ];

  if (includeFieldOfficer) {
    attributes.push([FIELD_OFFICER_ASSIGNED_SUM, "fieldOfficerAssigned"]);
  }

  // financialsOnly: callers that read only cost/support columns (statewise/districtwise
  // state-scoped financials, which run over every approval year) skip the per-project
  // correlated subqueries (UC certificates, bills, PFMS). Those ran once per project and
  // made the all-years query take ~60s, so statewise-status-counts timed out (504) on a
  // cache miss. Same joins and filters, so the project set is unchanged.
  const SKIPPED_FOR_FINANCIALS_ONLY = new Set([
    "certUcReceivedLakh",
    "billsCentralShareRupees",
    "pfmsCentralShareRupees",
  ]);
  const selectedAttributes = options.financialsOnly
    ? attributes.filter((a) => !(Array.isArray(a) && SKIPPED_FOR_FINANCIALS_ONLY.has(a[1])))
    : attributes;

  const projects = await db.sequelize.transaction(async (transaction) => {
    // Default work_mem is 4MB — this join+agg OOMs nationwide (35k projects / 400k units).
    await db.sequelize.query("SET LOCAL work_mem = '256MB'", { transaction });
    await db.sequelize.query("SET LOCAL hash_mem_multiplier = 2.0", { transaction }).catch(() => { });

    return db.projects.findAll({
      attributes: selectedAttributes,
      include: [
        getApprovedRefStatusInclude(),
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
          attributes: [],
          required: hasProjectCostFilter,
        },
        {
          model: db.pqProjectTypes,
          as: "pqProjectType",
          attributes: [],
          required: false,
        },
        {
          model: db.projectSubTypes,
          as: "projectSubType",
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
        "projectSubType.Id",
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

  // Trust each project's own unit-level dropped count (SUM of projectUnitDetails.droppedUnit)
  // as ground truth, rather than redistributing a state/year-level legacy drop total across
  // projects — that redistribution could mark a project "dropped" purely by proportional
  // allocation even when its actual units are geotagged, functional, and not dropped at all.
  for (const p of projects) {
    // excludeToBeDroppedUnits=true: to-be-dropped units leave the project's unit count
    // (SUM of noOfUnitsTobedropped, so a legacy row holding several units loses only
    // its to-be-dropped ones). Their status flags are 0, so the status sums are unchanged.
    if (excludeTbd) {
      const tbd = toInt(p.tbdUnits);
      p.excludedTbdUnits = tbd;
      p.nUnits = Math.max(0, toInt(p.nUnits) - tbd);
      p.tbdUnits = 0;
    }
    // Keep the projects.droppedUnitsNumber column. The loop below replaces
    // droppedUnitsNumber with the unit-level drop sum for the other dashboard counts.
    p.projectDroppedUnitsNumber = p.droppedUnitsNumber;
    const dropped = Math.min(toInt(p.nUnits), toInt(p.droppedUnits));
    p.droppedUnits = dropped;
    p.droppedUnitsNumber = dropped;
    p.unitDroppedUnits = dropped;
    if (!includeFieldOfficer) p.fieldOfficerAssigned = 0;
  }

  for (const p of projects) {
    const geotag = toInt(p.geotaggedUnits);
    p.geotaggedUnits = geotag;
    p.nonGeotaggedUnits = Math.max(0, toInt(p.nUnits) - p.droppedUnits - geotag);
    p.fieldOfficerAssigned = toInt(p.fieldOfficerAssigned);
    p.unitsCompleted = toInt(p.unitsCompleted);
    p.functionalUnits = toInt(p.functionalUnits);
    p.wipUnits = toInt(p.wipUnits);
    p.notStartedUnits = toInt(p.notStartedUnits);
    p.tbdUnits = toInt(p.tbdUnits);
  }

  await applyQprNonInfraProgressCounts(projects);

  // A project left with no units once its to-be-dropped units are removed drops out entirely.
  if (excludeTbd) {
    return projects.filter(
      (p) => !(p.excludedTbdUnits > 0 && toInt(p.nUnits) - toInt(p.droppedUnits) <= 0)
    );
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

// Nigrani dashboards fire several APIs per page load that all run this full-table query,
// each in its own transaction holding a pool connection for its whole run. Share one
// in-flight run (and reuse its result for a few seconds) between identical requests,
// as getPmjvkBaseStatsData does, so concurrent users don't exhaust the pool.
const nigraniBaseStatsInflight = new Map();

const getNigraniBaseStatsData = async (filters = {}, options = {}) => {
  const cacheKey = stableStringify({ f: filters, o: options });

  const existing = nigraniBaseStatsInflight.get(cacheKey);
  if (existing) return existing;

  const pending = loadNigraniBaseStatsData(filters, options).finally(() => {
    setTimeout(() => {
      if (nigraniBaseStatsInflight.get(cacheKey) === pending) {
        nigraniBaseStatsInflight.delete(cacheKey);
      }
    }, PMJVK_BASE_STATS_INFLIGHT_TTL_MS);
  });

  nigraniBaseStatsInflight.set(cacheKey, pending);
  return pending;
};

const loadNigraniBaseStatsData = async (filters = {}, options = {}) => {
  // districtId/blockId apply on unitDetails for Nigrani (units may differ from project geo).
  // minCost/maxCost/minUnitCost are PMJVK-only (non-Nigrani) project-cost filters — never apply here.
  const projectFilters = { ...filters };
  delete projectFilters.districtId;
  delete projectFilters.blockId;
  delete projectFilters.minCost;
  delete projectFilters.maxCost;
  delete projectFilters.minUnitCost;
  // PMJVK-only flags too: Nigrani figures do not change with them.
  delete projectFilters.excludeUtProjects;
  delete projectFilters.excludeToBeDroppedUnits;
  const projectWhere = await applyNigraniApprovalYearRangeFilter(
    await buildPmjvkOrmFilters(projectFilters),
    filters
  );
  const activeUnit = '("unitDetails"."isDeleted" IS NULL OR "unitDetails"."isDeleted" = \'0\')';
  const geotaggedUnit = buildNigraniGeotaggedUnitSql(activeUnit);
  const nonGeotaggedUnit = buildNigraniNonGeotaggedUnitSql(activeUnit);
  // Status: nigraniCurrentStatus when set, otherwise the unit's PMJVK counts (Bhuvan-photo
  // units mostly have no Nigrani status) — see nigraniEffectiveStatusSql.
  // Values: completed | wip | notStarted | new  ("New" is kept separate from Not Started).
  // isGeotagged = 1 overrides notStarted/new → WIP (geotagging means work has started). A
  // Bhuvan photo alone counts as geotagged but does not trigger that override.
  const nigraniStatus = nigraniEffectiveStatusSql(`"unitDetails"`);
  const nigraniCompletedUnit = `${nigraniStatus} = 'completed'`;
  const nigraniWipUnit = `(${nigraniStatus} = 'wip' OR COALESCE("unitDetails"."isGeotagged", 0) = 1) AND ${nigraniStatus} <> 'completed'`;
  const nigraniNotStartedUnit = `${nigraniStatus} = 'notStarted' AND COALESCE("unitDetails"."isGeotagged", 0) = 0`;
  const nigraniNewUnit = `${nigraniStatus} = 'new' AND COALESCE("unitDetails"."isGeotagged", 0) = 0`;
  // When true, each project×organization pair is a row so State vs CGO units split correctly.
  const groupByOrganization = options.groupByOrganization === true;
  // When true, bucket by unitDetails geography (units may differ from project geo).
  const groupByUnitDistrict = options.groupByUnitDistrict === true;
  const groupByUnitBlock = options.groupByUnitBlock === true;

  return db.sequelize.transaction(async (transaction) => {
    await db.sequelize.query("SET LOCAL work_mem = '128MB'", { transaction });

    // isNigrani=true dashboards: only units with isNigrani = 1. No project-type / cost
    // eligibility HAVING, and no APPROVED-status gate — the flag is the sole universe.
    const projects = await db.projects.findAll({
      attributes: [
        "Id",
        "nUnits",
        "stateId",
        groupByUnitDistrict
          ? [db.Sequelize.col("unitDetails.districtId"), "districtId"]
          : "districtId",
        ...(groupByUnitBlock
          ? [[db.Sequelize.col("unitDetails.blockId"), "blockId"]]
          : []),
        "yearApproval",
        "sectorId",
        "projectName",
        "legacyId",
        "msdpItemsName",
        "refSubItemsName",
        "pqProjectTypeId",
        "infrastructureType",
        "blockTownName",
        "districtName",
        "stateName",
        financialNumeric("totalProjectCost", "totalProjectCost"),
        financialNumeric("central_share_bill", "centralShareBill"),
        financialNumeric("state_share_bill", "stateShareBill"),
        financialNumeric("total_billed_amount", "totalBilledAmount"),
        financialNumeric("centralSupport", "centralSupport"),
        financialNumeric("stateSupport", "stateSupport"),
        financialNumeric("totalCentralUcReceived", "totalCentralUcReceived"),
        financialNumeric("totalStateUcReceived", "totalStateUcReceived"),
        financialNumeric("total_uc_pending", "totalUcPending"),
        financialNumeric("total_central_release", "totalCentralRelease"),
        financialNumeric("total_state_release", "totalStateRelease"),
        financialNumeric("total_central_expenditure", "totalCentralExpenditure"),
        [db.Sequelize.col("pqProjectType.name"), "pqProjectTypeName"],
        [db.Sequelize.col("projectSubType.legacyId"), "refSubItemsLegacyId"],
        [db.Sequelize.col("sector.name"), "sectorName"],
        [db.Sequelize.col("approvalFinancialYear.startYear"), "approvalFyStartYear"],
        [db.Sequelize.col("approvalFinancialYear.value"), "approvalFyValue"],
        groupByOrganization
          ? [db.Sequelize.col("unitDetails.organization"), "organization"]
          : [db.Sequelize.fn("MAX", db.Sequelize.col("unitDetails.organization")), "organization"],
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
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nigraniWipUnit} THEN 1 ELSE 0 END`)), "wipNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nigraniNotStartedUnit} THEN 1 ELSE 0 END`)), "notStartedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nigraniNewUnit} THEN 1 ELSE 0 END`)), "newNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${geotaggedUnit} AND ${nigraniCompletedUnit} THEN 1 ELSE 0 END`)), "completedGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${geotaggedUnit} AND ${nigraniWipUnit} THEN 1 ELSE 0 END`)), "wipGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${geotaggedUnit} AND ${nigraniNotStartedUnit} THEN 1 ELSE 0 END`)), "notStartedGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${geotaggedUnit} AND ${nigraniNewUnit} THEN 1 ELSE 0 END`)), "newGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nonGeotaggedUnit} AND ${nigraniCompletedUnit} THEN 1 ELSE 0 END`)), "completedNonGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nonGeotaggedUnit} AND ${nigraniWipUnit} THEN 1 ELSE 0 END`)), "wipNonGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nonGeotaggedUnit} AND ${nigraniNotStartedUnit} THEN 1 ELSE 0 END`)), "notStartedNonGeotaggedNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`CASE WHEN ${nonGeotaggedUnit} AND ${nigraniNewUnit} THEN 1 ELSE 0 END`)), "newNonGeotaggedNigraniUnits"],
        [db.Sequelize.fn("COUNT", db.Sequelize.col("unitDetails.Id")), "totalNigraniUnits"],
        [db.Sequelize.fn("SUM", db.Sequelize.literal(`
          CASE WHEN EXISTS (
            SELECT 1
            FROM attachments a
            WHERE a."entityId" = "unitDetails"."Id"
              AND a."attachmentType" = 'video'
          ) THEN 1 ELSE 0 END
        `)), "functionalNigraniUnits"],
        // unitsCompleted includes Functional units; functionalUnits is the Functional part of it
    [db.Sequelize.fn("SUM", db.Sequelize.literal('COALESCE("unitDetails"."noOfUnitsCompleted", 0) + COALESCE("unitDetails"."noOfUnitsCompletedNotFunctional", 0) + COALESCE("unitDetails"."noOfUnitsFunctional", 0)')), "unitsCompleted"],
        [db.Sequelize.fn("SUM", db.Sequelize.col("unitDetails.noOfUnitsFunctional")), "functionalUnits"],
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
          model: db.projectSubTypes,
          as: "projectSubType",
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
        buildNigraniUnitDetailsInclude(filters),
      ],
      where: projectWhere,
      group: [
        "projects.Id",
        "financialDetails.Id",
        "pqProjectType.Id",
        "projectSubType.Id",
        "sector.Id",
        "approvalFinancialYear.Id",
        ...(groupByOrganization ? ["unitDetails.organization"] : []),
        ...(groupByUnitDistrict ? ["unitDetails.districtId"] : []),
        ...(groupByUnitBlock ? ["unitDetails.blockId"] : []),
      ],
      subQuery: false,
      raw: true,
      transaction,
    });

    return projects;
  });
};

/**
 * Counts geo-tagged Nigrani units (isNigrani = 1 or Bhuvan photo; geotagged = isGeotagged = 1 or Bhuvan photo).
 * Returns { overall, byStateId, byDistrictId }.
 */
const getNigraniGeoCounts = async (filters = {}) => {
  const {
    stateId,
    districtId,
    year,
    yearFrom,
    yearUpTo,
    organization,
    minApprovalYear,
    maxApprovalYear,
  } = filters;

  const conditions = [
    `(p."isDeleted" IS NULL OR p."isDeleted" = '0')`,
    `(ud."isDeleted" IS NULL OR ud."isDeleted" = '0')`,
    nigraniUnitSql(`ud`),
    nigraniGeotaggedSql(`ud`),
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

  const startYearWhere = {};
  let hasApprovalYearBound = false;
  if (minApprovalYear !== undefined && minApprovalYear !== null && String(minApprovalYear).trim() !== "") {
    const minYear = parseInt(minApprovalYear, 10);
    if (Number.isFinite(minYear)) {
      startYearWhere[db.Sequelize.Op.gte] = minYear;
      hasApprovalYearBound = true;
    }
  }
  if (maxApprovalYear !== undefined && maxApprovalYear !== null && String(maxApprovalYear).trim() !== "") {
    const maxYear = parseInt(maxApprovalYear, 10);
    if (Number.isFinite(maxYear)) {
      startYearWhere[db.Sequelize.Op.lte] = maxYear;
      hasApprovalYearBound = true;
    }
  }
  if (hasApprovalYearBound) {
    const rangeYears = await db.financialYears.findAll({
      where: { startYear: startYearWhere },
      attributes: ["Id"],
      raw: true,
    });
    const rangeIds = rangeYears.map((f) => f.Id);
    if (rangeIds.length === 0) {
      conditions.push(`1 = 0`);
    } else {
      conditions.push(`p."yearApproval" IN (:approvalYearRangeIds)`);
      replacements.approvalYearRangeIds = rangeIds;
    }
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

/**
 * Raw totals from the pre-migration snapshot table, grouped by state and keyed by each
 * state's live "states.Id" (not the legacy table's own short "state_code", which is a
 * different identifier space — e.g. Tamil Nadu is stateCode "33" but states.Id
 * "3f3f2e699e8345e"). "states.stateCode" is a fixed-length column, so it's trimmed before
 * matching against the legacy table's state_code.
 */
const getLegacyTotalsByState = async (yearApprovalIds = null) => {
  if (Array.isArray(yearApprovalIds) && yearApprovalIds.length === 0) return {};

  const conditions = [];
  const replacements = {};
  if (yearApprovalIds) {
    conditions.push(`lp."year_approval" IN (:yearApprovalIds)`);
    replacements.yearApprovalIds = yearApprovalIds;
  }
  const whereSql = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = await db.sequelize.query(
    `SELECT
       s."Id" AS "stateId",
       SUM(CAST(COALESCE(lp.units_number, '0') AS INTEGER)) AS "totalLegacyUnits",
       SUM(CAST(COALESCE(lp.droped_unit, '0') AS INTEGER) + CAST(COALESCE(lp.new_drop, '0') AS INTEGER)) AS "totalLegacyDrops"
     FROM "physical_progress_till_01052025" lp
     JOIN states s ON TRIM(s."stateCode") = TRIM(lp."state_code")
     ${whereSql}
     GROUP BY s."Id"`,
    { replacements, type: db.Sequelize.QueryTypes.SELECT }
  );

  const byState = {};
  for (const row of rows) {
    const totalLegacyUnits = Number(row.totalLegacyUnits || 0);
    const totalLegacyDrops = Number(row.totalLegacyDrops || 0);
    byState[row.stateId] = {
      totalLegacyUnits,
      totalLegacyDrops,
      netLegacyActiveUnits: totalLegacyUnits - totalLegacyDrops,
    };
  }
  return byState;
};

/** Same totals as getLegacyTotalsByState, scoped to one state (matches the single-state raw SQL). */
const getLegacyTotalsForState = async (stateId, yearApprovalIds = null) => {
  const empty = { totalLegacyUnits: 0, totalLegacyDrops: 0, netLegacyActiveUnits: 0, liveTotalDroppedUnits: 0 };
  if (Array.isArray(yearApprovalIds) && yearApprovalIds.length === 0) return empty;

  const conditions = [`s."Id" = :stateId`];
  const replacements = { stateId };
  if (yearApprovalIds) {
    conditions.push(`lp."year_approval" IN (:yearApprovalIds)`);
    replacements.yearApprovalIds = yearApprovalIds;
  }

  const [rows, liveDropRows] = await Promise.all([
    db.sequelize.query(
      `SELECT
         SUM(CAST(COALESCE(lp.units_number, '0') AS INTEGER)) AS "totalLegacyUnits",
         SUM(CAST(COALESCE(lp.droped_unit, '0') AS INTEGER) + CAST(COALESCE(lp.new_drop, '0') AS INTEGER)) AS "totalLegacyDrops"
       FROM "physical_progress_till_01052025" lp
       JOIN states s ON TRIM(s."stateCode") = TRIM(lp."state_code")
       WHERE ${conditions.join(" AND ")}`,
      { replacements, type: db.Sequelize.QueryTypes.SELECT }
    ),
    // Live drop count includes APPROVED BY SLC which the main baseStats query excludes.
    // Used to detect new QPR drops that occurred after the May-2025 snapshot.
    db.sequelize.query(
      `SELECT COALESCE(SUM(pud."droppedUnit"), 0) AS "liveTotalDroppedUnits"
       FROM "projectUnitDetails" pud
       JOIN projects p ON p."Id" = pud."projectId"
       JOIN "refStatuses" rs ON rs."Id" = p."refStatusId"
         AND rs.name IN ('APPROVED', 'APPROVED BY SLC')
       WHERE p."stateId" = :stateId
         AND (pud."isDeleted" IS NULL OR pud."isDeleted" = '0')`,
      { replacements: { stateId }, type: db.Sequelize.QueryTypes.SELECT }
    ),
  ]);

  const totalLegacyUnits = Number(rows[0]?.totalLegacyUnits || 0);
  const totalLegacyDrops = Number(rows[0]?.totalLegacyDrops || 0);
  const liveTotalDroppedUnits = Number(liveDropRows[0]?.liveTotalDroppedUnits || 0);
  return {
    totalLegacyUnits,
    totalLegacyDrops,
    netLegacyActiveUnits: totalLegacyUnits - totalLegacyDrops,
    liveTotalDroppedUnits,
  };
};

/**
 * Nationwide legacy-implied drop total (state + central legacy snapshot tables combined),
 * with no state/district grouping — used only to reconcile the India-wide (unfiltered)
 * dashboard total against the reference figure. State/district views intentionally do NOT
 * use this — they trust each project's own raw unit-level dropped count instead, since the
 * legacy-implied total can be wrong at the individual-project level (see loadPmjvkBaseStatsData).
 */
const getLegacyDropsIndiaWideTotal = async () => {
  const [stateRows, centralRows] = await Promise.all([
    db.sequelize.query(
      `SELECT SUM(CAST(COALESCE(droped_unit, '0') AS INTEGER) + CAST(COALESCE(new_drop, '0') AS INTEGER)) AS "totalDrops"
       FROM "physical_progress_till_01052025"`,
      { type: db.Sequelize.QueryTypes.SELECT }
    ),
    db.sequelize.query(
      `SELECT SUM(CAST(COALESCE(droped_unit, '0') AS INTEGER) + CAST(COALESCE(new_drop, '0') AS INTEGER)) AS "totalDrops"
       FROM "physical_progress_central_till_01052025"`,
      { type: db.Sequelize.QueryTypes.SELECT }
    ),
  ]);
  return Number(stateRows[0]?.totalDrops || 0) + Number(centralRows[0]?.totalDrops || 0);
};

const getStatusAndScale = (p, statusFilter, { wipActivityProjectIds = null } = {}) => {
  const nUnits = toNumber(p.nUnits);
  const unitsCompleted = toNumber(p.unitsCompleted);
  const functionalUnits = toNumber(p.functionalUnits);
  const droppedUnits = toNumber(p.droppedUnits);
  const wipUnits = toNumber(p.wipUnits);
  const notStartedUnits = toNumber(p.notStartedUnits);
  const tbdUnits = toNumber(p.tbdUnits);

  // unitsCompleted already includes functionalUnits
  const isComplete = (nUnits === (unitsCompleted + droppedUnits));
  const physicalStatus = isComplete ? 'Complete' : 'Not Complete';

  const effectiveUnits = nUnits - droppedUnits;

  // Calculate the incomplete components exactly matching the legacy dashboard loops
  // let wipUnitsMatched = 0;
  // if (physicalStatus === 'Not Complete' && wipUnits > 0) {
  //   wipUnitsMatched = wipUnits;
  // }
  // let notStartedUnitsMatched = 0;
  // if (physicalStatus === 'Not Complete' && wipUnits === 0 && unitsCompleted === 0 && tbdUnits === 0 && notStartedUnits > 0) {
  //   notStartedUnitsMatched = notStartedUnits;
  // }
  // let tbdUnitsMatched = 0;
  // if (physicalStatus === 'Not Complete' && wipUnits === 0 && unitsCompleted === 0 && tbdUnits > 0) {
  //   tbdUnitsMatched = tbdUnits;
  // }

  // const projectCompletedUnits = Math.max(0, effectiveUnits - wipUnitsMatched - notStartedUnitsMatched - tbdUnitsMatched);
  const projectCompletedUnits = Math.max(
    0,
    effectiveUnits - wipUnits - notStartedUnits - tbdUnits
  );
  let matchesFilter = true;
  let statusUnits = effectiveUnits;
  // Financial figures (cost, central/state share, UC, etc.) reflect the gross sanctioned/
  // committed amount for a project regardless of later drop status — money already
  // allocated doesn't retroactively vanish when a unit is dropped. Only unit-count totals
  // (statusUnits/effectiveUnits above) are net of drops.
  let scale = D(1);

  const geotaggedUnits = toNumber(p.geotaggedUnits);

  if (statusFilter && statusFilter !== 'All') {
    if (statusFilter === 'Completed') {
      matchesFilter = (projectCompletedUnits > 0);
      statusUnits = projectCompletedUnits;
      scale = gt(effectiveUnits, 0) ? div(projectCompletedUnits, effectiveUnits) : D(0);
    } else if (statusFilter === 'Functional') {
      matchesFilter = (functionalUnits > 0);
      statusUnits = functionalUnits;
      scale = gt(effectiveUnits, 0) ? div(functionalUnits, effectiveUnits) : D(0);
    } else if (statusFilter === 'WIP') {
      // Include projects with formal WIP units, lat/lng geotagged, or any extended WIP signal
      // (isGeotagged flag, nigraniCurrentStatus wip/completed, or Bhuvan photos)
      const hasWipActivity = wipActivityProjectIds != null && wipActivityProjectIds.has(p.Id);
      matchesFilter = (physicalStatus === 'Not Complete' && (wipUnits > 0 || geotaggedUnits > 0 || hasWipActivity));
      statusUnits = wipUnits > 0 ? wipUnits : (geotaggedUnits > 0 ? geotaggedUnits : 1);
      scale = gt(effectiveUnits, 0) ? div(statusUnits, effectiveUnits) : D(0);
    } else if (statusFilter === 'Not Started') {
      // A project is Not Started only if NO unit has any WIP signal:
      // formal counts, lat/lng geotagging, isGeotagged flag, nigraniCurrentStatus, or Bhuvan photos
      const hasWipActivity = wipActivityProjectIds != null && wipActivityProjectIds.has(p.Id);
      matchesFilter = (physicalStatus === 'Not Complete' && unitsCompleted === 0 && functionalUnits === 0 && wipUnits === 0 && notStartedUnits > 0 && geotaggedUnits === 0 && !hasWipActivity);
      statusUnits = notStartedUnits;
      scale = gt(effectiveUnits, 0) ? div(notStartedUnits, effectiveUnits) : D(0);
    } else if (statusFilter === 'TBD') {
      matchesFilter = (physicalStatus === 'Not Complete' && unitsCompleted === 0 && functionalUnits === 0 && wipUnits === 0 && tbdUnits > 0);
      statusUnits = tbdUnits;
      scale = gt(effectiveUnits, 0) ? div(tbdUnits, effectiveUnits) : D(0);
    } else if (statusFilter === 'Overdue') {
      matchesFilter = false;
      statusUnits = 0;
      scale = D(0);
    }
  }
  // else if (statusFilter === 'Not Started') {
  //       matchesFilter = (physicalStatus === 'Not Complete' && unitsCompleted === 0 && wipUnits === 0 && notStartedUnits > 0);
  //       statusUnits = notStartedUnits;
  //       scale = effectiveUnits > 0 ? (notStartedUnits / effectiveUnits) : 0;
  //     }
  return { matchesFilter, statusUnits, scale };
};

module.exports = {
  getPmjvkBaseStatsData,
  invalidatePmjvkBaseStats,
  getNigraniBaseStatsData,
  getNigraniGeoCounts,
  getStatusAndScale,
  resolveYearApprovalIds,
  scaleWholeNumbersToSum,
  getLegacyTotalsByState,
  getLegacyTotalsForState,
  getLegacyDropsIndiaWideTotal
};
