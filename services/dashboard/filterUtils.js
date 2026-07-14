const db = require("../../models");

const hasFilterValue = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

const parseIsMsdp = (isMsdp) => {
  if (!hasFilterValue(isMsdp)) return null;
  const val = String(isMsdp).toLowerCase().trim();
  if (val === "true") return true;
  if (val === "false") return false;
  if (val === "all") return "all";
  return null;
};

const parseIsNigrani = (isNigrani) => {
  if (!hasFilterValue(isNigrani)) return null;
  const val = String(isNigrani).toLowerCase().trim();
  if (val === "true") return true;
  if (val === "false") return false;
  return null;
};

const buildPmjvkOrmFilters = async (filters = {}) => {
  const { stateId, districtId, year, yearUpTo, yearFrom } = filters;

  const projectWhere = {
    [db.Sequelize.Op.and]: [
      db.sequelize.literal(
        `("projects"."isDeleted" IS NULL OR "projects"."isDeleted" = '0')`
      )
    ]
  };

  if (stateId) {
    projectWhere.stateId = stateId;
  }
  if (districtId) {
    projectWhere.districtId = districtId;
  }

  if (year && year !== "All") {
    const fy = await db.financialYears.findOne({
      where: {
        [db.Sequelize.Op.or]: [
          { startYear: parseInt(year, 10) || 0 },
          { value: year }
        ]
      }
    });
    if (fy) {
      projectWhere.yearApproval = fy.Id;
    } else {
      projectWhere.yearApproval = year;
    }
  } else {
    const yearConds = [];
    if (yearFrom) {
      const fyears = await db.financialYears.findAll({
        where: { value: { [db.Sequelize.Op.gte]: yearFrom } }
      });
      yearConds.push({ yearApproval: { [db.Sequelize.Op.in]: fyears.map(f => f.Id) } });
    }
    if (yearUpTo) {
      const fyears = await db.financialYears.findAll({
        where: { value: { [db.Sequelize.Op.lte]: yearUpTo } }
      });
      yearConds.push({ yearApproval: { [db.Sequelize.Op.in]: fyears.map(f => f.Id) } });
    }
    if (yearConds.length > 0) {
      if (yearConds.length === 1) {
        Object.assign(projectWhere, yearConds[0]);
      } else {
        projectWhere[db.Sequelize.Op.and] = yearConds;
      }
    }
  }

  return projectWhere;
};

const getApprovedRefStatusInclude = () => ({
  model: db.refStatuses,
  as: "refStatus",
  attributes: [],
  required: true,
  where: { name: "APPROVED" },
});

const addLegacyYearFilter = (filters, isMsdp) => {
  if (isMsdp === true) return { ...filters, yearUpTo: "2017-18", yearFrom: undefined };
  if (isMsdp === false) return { ...filters, yearFrom: "2018-19", yearUpTo: undefined };
  return filters; // "all" — no year filter
};

/** SQL fragment: unit was geo-tagged via Nigrani app/API, not Bhuvan CSV import. */
const NIGRANI_SOURCED_UNIT_SQL = `(
  COALESCE("unitDetails"."isNigrani", 0) = 1
  OR COALESCE("unitDetails"."isGeotagged", 0) = 1
  OR EXISTS (
    SELECT 1
    FROM attachments a
    WHERE a."entityId" = "unitDetails"."Id"
      AND a."entityType" = 'PROJECT_UNIT_IMAGE'
      AND a."attachmentType" = 'image'
  )
)`;

const buildNigraniGeotaggedUnitSql = (activeUnitSql) =>
  `${activeUnitSql} AND "unitDetails".lat IS NOT NULL AND "unitDetails".lng IS NOT NULL AND ("unitDetails"."droppedUnit" IS NULL OR "unitDetails"."droppedUnit" = 0) AND ${NIGRANI_SOURCED_UNIT_SQL}`;

const buildNigraniNonGeotaggedUnitSql = (activeUnitSql) =>
  `${activeUnitSql} AND ("unitDetails"."droppedUnit" IS NULL OR "unitDetails"."droppedUnit" = 0) AND NOT (
    "unitDetails".lat IS NOT NULL
    AND "unitDetails".lng IS NOT NULL
    AND ${NIGRANI_SOURCED_UNIT_SQL}
  )`;

const nigraniSourcedUnitWhere = () => ({
  [db.Sequelize.Op.or]: [
    { isNigrani: 1 },
    { isGeotagged: 1 },
    db.sequelize.literal(`
      EXISTS (
        SELECT 1
        FROM attachments a
        WHERE a."entityId" = "projectUnitDetails"."Id"
          AND a."entityType" = 'PROJECT_UNIT_IMAGE'
          AND a."attachmentType" = 'image'
      )
    `),
  ],
});

const nigraniGeotaggedUnitWhere = () => ({
  [db.Sequelize.Op.and]: [
    { lat: { [db.Sequelize.Op.not]: null } },
    { lng: { [db.Sequelize.Op.not]: null } },
    nigraniSourcedUnitWhere(),
  ],
});

const buildUnitDetailsInclude = (filters = {}) => {
  const hasOrg = hasFilterValue(filters.organization);
  const whereConditions = [
    db.sequelize.literal(
      `("unitDetails"."isDeleted" IS NULL OR "unitDetails"."isDeleted" = '0')`
    ),
  ];
  if (hasOrg) {
    whereConditions.push({ organization: String(filters.organization).trim() });
  }
  return {
    model: db.projectUnitDetails,
    as: "unitDetails",
    attributes: [],
    required: hasOrg,
    where:
      whereConditions.length === 1
        ? whereConditions[0]
        : { [db.Sequelize.Op.and]: whereConditions },
  };
};

const buildPmjvkProjectExclusionHaving = (filters = {}) => {
  if (hasFilterValue(filters.organization)) {
    return db.Sequelize.literal(`
      (
        "projects"."projectName" IS NOT NULL
        AND TRIM("projects"."projectName") <> ''
      )
    `);
  }

  return db.Sequelize.literal(`
    (
      "projects"."projectName" IS NOT NULL
      AND TRIM("projects"."projectName") <> ''
      AND
      (
        (
          EXISTS (SELECT 1 FROM "financialYears" fy WHERE fy."Id" = "projects"."yearApproval" AND fy."startYear" > 2017)
          AND (
             "pqProjectType"."name" <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training'
          )
        )
        OR
        (
          EXISTS (SELECT 1 FROM "financialYears" fy WHERE fy."Id" = "projects"."yearApproval" AND fy."startYear" <= 2017)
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
  `);
};

const buildNigraniProjectExclusionHaving = (filters = {}) => {
  if (hasFilterValue(filters.organization)) {
    return db.Sequelize.literal(`
      (
        "projects"."projectName" IS NOT NULL
        AND TRIM("projects"."projectName") <> ''
      )
    `);
  }

  return db.Sequelize.literal(`
    (
      "projects"."projectName" IS NOT NULL
      AND TRIM("projects"."projectName") <> ''
      AND
      (
        (
          EXISTS (SELECT 1 FROM "financialYears" fy WHERE fy."Id" = "projects"."yearApproval" AND fy."startYear" > 2017)
          AND "pqProjectType"."name" <> 'Non Civil works- Bicycle/ furniture/ Equipment/ Training'
        )
        OR
        (
          EXISTS (SELECT 1 FROM "financialYears" fy WHERE fy."Id" = "projects"."yearApproval" AND fy."startYear" <= 2017)
          AND "pqProjectType"."name" NOT IN (
            'IAY', 'AWC', 'HandPump', 'Drinking Water', 'Sanitation Projects',
            'Non Civil works- Bicycle/ furniture/ Equipment/ Training',
            'SMART Classroom/ Computer Lab/ Teaching Aid in school'
          )
          AND MIN("unitDetails"."unitCost") > 20
        )
      )
    )
  `);
};

module.exports = {
  hasFilterValue,
  parseIsMsdp,
  parseIsNigrani,
  buildPmjvkOrmFilters,
  addLegacyYearFilter,
  getApprovedRefStatusInclude,
  buildUnitDetailsInclude,
  buildPmjvkProjectExclusionHaving,
  buildNigraniProjectExclusionHaving,
  NIGRANI_SOURCED_UNIT_SQL,
  buildNigraniGeotaggedUnitSql,
  buildNigraniNonGeotaggedUnitSql,
  nigraniSourcedUnitWhere,
  nigraniGeotaggedUnitWhere,
};
