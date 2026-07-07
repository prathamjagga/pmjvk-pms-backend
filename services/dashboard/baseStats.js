"use strict";

const db = require("../../models");
const { buildPmjvkOrmFilters, getApprovedRefStatusInclude } = require("./filterUtils");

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

  // ✅ Dynamic unitDetails include
  const unitDetailsInclude = {
    model: db.projectUnitDetails,
    as: "unitDetails",
    attributes: [],
    required: false,
    // ✅ Original used { isDeleted: 0 } — fix type issue with literal
    where: db.sequelize.literal(
      `("unitDetails"."isDeleted" IS NULL OR "unitDetails"."isDeleted" = '0')`
    )
  };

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
    // ✅ HAVING only for geotagged breakdown, none for original
    ...(options.isGeotaggedBreakdown ? {
  having: db.Sequelize.literal(`
    (
      "projects"."projectName" IS NOT NULL
      AND TRIM("projects"."projectName") <> ''
      AND "projects"."typeString" NOT LIKE 'central%'
      AND
      (
        (
          "projects"."isPmjvk" = 1
          AND (
             "pqProjectType"."name" <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training'
          )
        )
        OR
        (
          "projects"."isPmjvk" = 0
          AND (
             "pqProjectType"."name" NOT IN (
              'IAY',
              'AWC',
              'HandPump',
              'Drinking Water',
              'Sanitation Projects',
              'Non Civil works- Bicycle/ furniture/ Equipment/ Training',
              'SMART Classroom/ Computer Lab/ Teaching Aid in school'
            )
          )
          AND MIN("unitDetails"."unitCost") > 20
        )
      )
    )
  `)
} : {}),
    subQuery: false,
    raw: true,
  });

  return projects;
};

const getNigraniBaseStatsData = async (filters = {}) => {
  const projectWhere = await buildPmjvkOrmFilters(filters);
  const activeUnit = '("unitDetails"."isDeleted" IS NULL OR "unitDetails"."isDeleted" = \'0\')';
  const geotaggedUnit = `${activeUnit} AND "unitDetails".lat IS NOT NULL AND "unitDetails".lng IS NOT NULL AND ("unitDetails"."droppedUnit" IS NULL OR "unitDetails"."droppedUnit" = 0)`;
  const nonGeotaggedUnit = `${activeUnit} AND ("unitDetails".lat IS NULL OR "unitDetails".lng IS NULL) AND ("unitDetails"."droppedUnit" IS NULL OR "unitDetails"."droppedUnit" = 0)`;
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
     [db.Sequelize.fn("SUM", db.Sequelize.literal(
  'CASE WHEN ("unitDetails"."isDeleted" IS NULL OR "unitDetails"."isDeleted" = \'0\') AND "unitDetails".lat IS NOT NULL AND "unitDetails".lng IS NOT NULL AND ("unitDetails"."droppedUnit" IS NULL OR "unitDetails"."droppedUnit" = 0) THEN 1 ELSE 0 END'
)), "geotaggedUnits"],

[db.Sequelize.fn("SUM", db.Sequelize.literal(
  'CASE WHEN ("unitDetails"."isDeleted" IS NULL OR "unitDetails"."isDeleted" = \'0\') AND ("unitDetails".lat IS NULL OR "unitDetails".lng IS NULL) AND ("unitDetails"."droppedUnit" IS NULL OR "unitDetails"."droppedUnit" = 0) THEN 1 ELSE 0 END'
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
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
        attributes: [],
       required: false, 
      }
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
    having: db.Sequelize.literal(`
      (
        "projects"."projectName" IS NOT NULL
        AND TRIM("projects"."projectName") <> ''
        AND "projects"."typeString" NOT LIKE 'central%'
        AND
        (
          (
            "projects"."isPmjvk" = 1
            AND "pqProjectType"."name" <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training'
          )
          OR
          (
            "projects"."isPmjvk" = 0
            AND "pqProjectType"."name" NOT IN (
              'IAY', 'AWC', 'HandPump', 'Drinking Water', 'Sanitation Projects',
              'Non Civil works- Bicycle/ furniture/ Equipment/ Training',
              'SMART Classroom/ Computer Lab/ Teaching Aid in school'
            )
            AND MIN("unitDetails"."unitCost") > 20
          )
        )
      )
    `),
    subQuery: false,
    raw: true,
    transaction,
  });

    return projects;
  });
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
  getStatusAndScale
};
