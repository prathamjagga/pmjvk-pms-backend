"use strict";

const db = require("../../models");
const { buildPmjvkOrmFilters, getApprovedRefStatusInclude, buildNigraniGeotaggedUnitSql, buildNigraniNonGeotaggedUnitSql, buildUnitDetailsInclude, buildPmjvkProjectExclusionHaving, buildNigraniProjectExclusionHaving } = require("./filterUtils");

const toInt = (value) => Math.round(Number(value) || 0);

// Reduce NS / WIP / TBD by the assigned drop so Completed is never eaten into.
const absorbDropFromIncompleteStatuses = (p, dropped) => {
  let remaining = toInt(dropped);
  const takeFrom = (field) => {
    if (remaining <= 0) return;
    const available = toInt(p[field]);
    const take = Math.min(available, remaining);
    p[field] = available - take;
    remaining -= take;
  };
  // Apply only on Not Started / In Progress / TBD — never on Completed.
  takeFrom("notStartedUnits");
  takeFrom("wipUnits");
  takeFrom("tbdUnits");
};

const getIncompleteUnits = (p) =>
  toInt(p.wipUnits) + toInt(p.notStartedUnits) + toInt(p.tbdUnits);

// Project is Complete when no incomplete statuses remain (drop must not flip Completed → WIP).
const isProjectPhysicallyComplete = (p) => {
  const completed = toInt(p.unitsCompleted);
  return (
    completed > 0 &&
    toInt(p.wipUnits) === 0 &&
    toInt(p.notStartedUnits) === 0 &&
    toInt(p.tbdUnits) === 0
  );
};

// Distribute full legacy drop as whole units (keeps net = sanctioned − legacy drop).
// Prefer Not Started / WIP / TBD projects first so Completed stays Completed in drilldowns.
const distributeLegacyDrop = (groupProjects, legacyDrop) => {
  const targetDrop = toInt(legacyDrop);

  if (targetDrop <= 0) {
    for (const p of groupProjects) {
      p.droppedUnits = 0;
      p.droppedUnitsNumber = 0;
    }
    return;
  }

  for (const p of groupProjects) {
    p.droppedUnits = 0;
    p.droppedUnitsNumber = 0;
  }

  const assignByWeight = (candidates, dropToAssign, weightFn) => {
    if (dropToAssign <= 0 || !candidates.length) return dropToAssign;

    const shares = candidates.map((p) => {
      const weight = weightFn(p);
      const nUnits = toInt(p.nUnits);
      const already = toInt(p.droppedUnits);
      const room = Math.max(0, nUnits - already);
      return { p, weight, room, floor: 0, remainder: 0 };
    }).filter((row) => row.room > 0 && row.weight > 0);

    const totalWeight = shares.reduce((sum, row) => sum + row.weight, 0);
    if (!shares.length || totalWeight <= 0) return dropToAssign;

    const totalRoom = shares.reduce((sum, row) => sum + row.room, 0);
    const applyDrop = Math.min(dropToAssign, totalRoom);

    for (const row of shares) {
      const exact = applyDrop * (row.weight / totalWeight);
      row.floor = Math.min(row.room, Math.floor(exact));
      row.remainder = exact - Math.floor(exact);
    }

    let assigned = shares.reduce((sum, row) => sum + row.floor, 0);
    let remaining = applyDrop - assigned;
    shares.sort((a, b) => b.remainder - a.remainder || b.weight - a.weight || b.room - a.room);

    for (let i = 0; i < shares.length && remaining > 0; i++) {
      const room = shares[i].room - shares[i].floor;
      if (room <= 0) continue;
      shares[i].floor += 1;
      remaining -= 1;
    }

    // Fill any leftover caused by room caps (largest-remainder alone only adds +1 each).
    if (remaining > 0) {
      shares.sort((a, b) => (b.room - b.floor) - (a.room - a.floor));
      for (let i = 0; i < shares.length && remaining > 0; i++) {
        const room = shares[i].room - shares[i].floor;
        if (room <= 0) continue;
        const take = Math.min(room, remaining);
        shares[i].floor += take;
        remaining -= take;
      }
    }

    for (const { p, floor } of shares) {
      if (floor <= 0) continue;
      p.droppedUnits = toInt(p.droppedUnits) + floor;
      p.droppedUnitsNumber = p.droppedUnits;
    }

    return dropToAssign - applyDrop + remaining;
  };

  // 1) Apply on incomplete projects only (NS / WIP / TBD).
  let remainingDrop = assignByWeight(
    groupProjects.filter((p) => getIncompleteUnits(p) > 0),
    targetDrop,
    (p) => getIncompleteUnits(p)
  );

  // 2) Only if incomplete projects can't absorb full legacy drop, use remaining room on any project.
  //    Status absorption still protects Completed display (see absorb + isProjectPhysicallyComplete).
  if (remainingDrop > 0) {
    remainingDrop = assignByWeight(
      groupProjects,
      remainingDrop,
      (p) => Math.max(0, toInt(p.nUnits) - toInt(p.droppedUnits))
    );
  }

  for (const p of groupProjects) {
    absorbDropFromIncompleteStatuses(p, p.droppedUnits);
  }
};

const getPmjvkBaseStatsData = async (filters = {}, options = {}) => {
  const projectWhere = await buildPmjvkOrmFilters(filters);

  // ✅ New logic only for geotagged breakdown
  if (options.isGeotaggedBreakdown) {
    // Get excluded pqProjectType IDs based on isPmjvk logic
    const [pmjvkExcluded, msdpExcluded] = await Promise.all([
      db.pqProjectTypes.findAll({
        attributes: ["Id"],
        where: {
          name: 'Non Civil works- Bicycle/ furniture/ Equipment/ Training'
        },
        raw: true
      }),
      db.pqProjectTypes.findAll({
        attributes: ["Id"],
        where: {
          name: {
            [db.Sequelize.Op.in]: [
              'Non Civil works- Bicycle/ furniture/ Equipment/ Training',
              'IAY', 'AWC', 'HandPump', 'Drinking Water',
              'Sanitation Projects',
              'SMART Classroom/ Computer Lab/ Teaching Aid in school'
            ]
          }
        },
        raw: true
      })
    ]);

    const pmjvkExcludedIds = pmjvkExcluded.map(t => t.Id);
    const msdpExcludedIds = msdpExcluded.map(t => t.Id);

    projectWhere[db.Sequelize.Op.and] = projectWhere[db.Sequelize.Op.and] || [];
    projectWhere[db.Sequelize.Op.and].push({
      [db.Sequelize.Op.or]: [
        // PMJVK: isPmjvk=1, exclude Non Civil only
        {
          isPmjvk: 1,
          pqProjectTypeId: {
            [db.Sequelize.Op.notIn]: pmjvkExcludedIds
          }
        },
        // MSDP: isPmjvk=0, exclude 7 types + unitCost > 20
        {
          isPmjvk: 0,
          pqProjectTypeId: {
            [db.Sequelize.Op.notIn]: msdpExcludedIds
          },
        }
      ]
    });
  }

  // Dynamic unitDetails include (supports organization filter)
  const unitDetailsInclude = buildUnitDetailsInclude(filters);

  const projects = await db.projects.findAll({
    attributes: [
      "Id",
      "nUnits",
      "isPmjvk",           // ✅ added for geotagged breakdown
      "droppedUnitsNumber", // ✅ added for geotagged breakdown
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
      [db.Sequelize.col("financialDetails.centralSupport"), "centralSupport"],
      [db.Sequelize.col("financialDetails.stateSupport"), "stateSupport"],
      [db.Sequelize.col("financialDetails.totalCentralUcReceived"), "totalCentralUcReceived"],
      [db.Sequelize.col("financialDetails.totalStateUcReceived"), "totalStateUcReceived"],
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
        required: false,
      },
      unitDetailsInclude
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
    // HAVING only for geotagged breakdown, none for original
    ...(options.isGeotaggedBreakdown ? {
      having: buildPmjvkProjectExclusionHaving(filters)
    } : {}),
    subQuery: false,
    raw: true,
  });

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

  const stateYearNUnits = {};
  const orgYearNUnits = {};

  for (const p of projects) {
    const isCentral = p.organization && !["state", "State", "STATE"].includes(p.organization.trim());
    if (isCentral) {
      const keyOY = `${p.organization.trim()}_${p.yearApproval}`;
      orgYearNUnits[keyOY] = (orgYearNUnits[keyOY] || 0) + toInt(p.nUnits);
    } else {
      const keySY = `${p.stateId}_${p.yearApproval}`;
      stateYearNUnits[keySY] = (stateYearNUnits[keySY] || 0) + toInt(p.nUnits);
    }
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
    // Keep Completed intact: status reduction only from NS / WIP / TBD.
    absorbDropFromIncompleteStatuses(p, dropped);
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
        [db.Sequelize.col("financialDetails.centralSupport"), "centralSupport"],
        [db.Sequelize.col("financialDetails.stateSupport"), "stateSupport"],
        [db.Sequelize.col("financialDetails.totalCentralUcReceived"), "totalCentralUcReceived"],
        [db.Sequelize.col("financialDetails.totalStateUcReceived"), "totalStateUcReceived"],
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
  const { stateId, districtId } = filters;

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

const getStatusAndScale = (p, statusFilter) => {
  const nUnits = parseFloat(p.nUnits || 0);
  const unitsCompleted = parseFloat(p.unitsCompleted || 0);
  const droppedUnits = parseFloat(p.droppedUnits || 0);
  const wipUnits = parseFloat(p.wipUnits || 0);
  const notStartedUnits = parseFloat(p.notStartedUnits || 0);
  const tbdUnits = parseFloat(p.tbdUnits || 0);

  // Do NOT use (nUnits === completed + dropped) — legacy drop on a Completed project
  // would flip it to Not Complete and surface stale WIP in district drilldowns.
  const physicalStatus = isProjectPhysicallyComplete(p) ? 'Complete' : 'Not Complete';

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

  return { matchesFilter, statusUnits, scale, physicalStatus };
};

module.exports = {
  getPmjvkBaseStatsData,
  getNigraniBaseStatsData,
  getNigraniGeoCounts,
  getStatusAndScale,
  isProjectPhysicallyComplete,
};
