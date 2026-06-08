const db = require("../models");
const projects = db.projects;
const { generateProjectUniqueId } = require("../utils/projectUniqueId");
const { genrateUUI } = require("../utils/generateUniqueId");
const { Op } = db.Sequelize;

const ROLE_PROJECT_VISIBILITY = {
  "Ministry Admin": ["State Agency", "District Agency", "Implementing Agency", "CGO( Central Government Organization)"],
  "State Agency": ["District Agency", "District", "IA", "State Agency"],
  "District Agency": ["District Agency"],
  "Implementing Agency": ["Implementing Agency"],
  "Line Ministry": ["State Agency", "District Agency", "Implementing Agency", "CGO( Central Government Organization)"],
  "CGO( Central Government Organization)": ["CGO( Central Government Organization)"],
};

const ROLE_ADDITIONAL_SCOPE = {
  "Ministry Admin": [],
  "State Agency": ["same_state"],
  "District Agency": ["same_district"],
  "Implementing Agency": ["same_district"],
  "Line Ministry": [],
  "CGO( Central Government Organization)": ["same_creator"],
};

const PROJECT_UNIT_OFFICER_TYPES = {
  DISTRICT_OFFICER: "DISTRICT_OFFICER",
  FIELD_OFFICER: "FIELD_OFFICER",
};

const ALLOWED_INIT_CREATOR_ROLES = [
  "District Agency",
  "State Agency",
  "CGO( Central Government Organization)",
  "Implementing Agency",
];

const ALLOWED_SUBMIT_ROLES = [
  "District Agency",
  "Implementing Agency",
  "Line Ministry",
  "Ministry Admin",
];
const ALLOWED_BATCH_SUBMIT_ROLES = ["CGO( Central Government Organization)", "State Agency"];
const ALLOWED_APPROVE_REJECT_ROLES = ["Line Ministry", "Ministry Admin"];
const ALLOWED_SAVE_FINANCIAL_PLANNING_ROLES = ["State", "CGO( Central Government Organization)"];
const APPROVE_REJECT_ACTIONS = ["APPROVED", "REJECTED"];

const getCurrentFinancialYearStart = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  return month >= 3 ? year : year - 1;
};

const formatBatchSequenceNumber = (existingBatchCount) =>
  String(existingBatchCount + 1).padStart(4, "0");

const buildBatchSlug = (stateShortName, financialYearStart, sequenceNumber) =>
  `${stateShortName}-${financialYearStart}-${sequenceNumber}`;

const buildLastRemarkUpdate = (remarks) =>
  remarks !== undefined ? { lastRemark: remarks } : {};

const recordProjectApprovalChange = async ({
  projectId,
  action,
  levelIndex,
  previousStatus,
  newStatus,
  remarks,
  actorId,
  actorRoleId = null,
  batchId = null,
  transaction = null,
}) => {
  await db.projectApprovalLogs.create(
    {
      projectId,
      action,
      levelIndex,
      previousStatus,
      newStatus,
      remarks: remarks ?? null,
      actorId,
      actorRoleId,
      batchId,
      createdBy: actorId,
      updatedBy: actorId,
    },
    { transaction }
  );
};

const APPROVAL_PIPELINE_TEMPLATES = {
  "District Agency": [
    ["District Agency"],
    ["State Agency"],
    ["Ministry Admin", "SC", "EC"],
    ["Line Ministry"],
    ["Ministry Admin", "SC", "EC"],
  ],
  "Implementing Agency": [
    ["Implementing Agency"],
    ["State Agency"],
    ["Ministry Admin", "SC", "EC"],
    ["Line Ministry"],
    ["Ministry Admin", "SC", "EC"],
  ],
  "State Agency": [
    ["State Agency"],
    ["Ministry Admin", "SC", "EC"],
    ["Line Ministry"],
    ["Ministry Admin", "SC", "EC"],
  ],
  "CGO( Central Government Organization)": [
    ["CGO( Central Government Organization)"],
    ["Ministry Admin", "SC", "EC"],
    ["Line Ministry"],
    ["Ministry Admin", "SC", "EC"],
  ],
};

const PROJECT_UNIT_OFFICER_TYPE_VALUES = Object.values(PROJECT_UNIT_OFFICER_TYPES);
const PROJECT_UNIT_ASSIGN_FILTERS = {
  ALL: "ALL",
  DISTRICT_OFFICER_UNASSIGNED: "DISTRICT_OFFICER_UNASSIGNED",
  DISTRICT_OFFICER_ASSIGNED: "DISTRICT_OFFICER_ASSIGNED",
  FIELD_OFFICER_ASSIGNED: "FIELD_OFFICER_ASSIGNED",
  FIELD_OFFICER_UNASSIGNED: "FIELD_OFFICER_UNASSIGNED",
  BOTH_OFFICER_ASSIGNED: "BOTH_OFFICER_ASSIGNED",
  BOTH_OFFICER_UNASSIGNED: "BOTH_OFFICER_UNASSIGNED",
};
const PROJECT_UNIT_ASSIGN_FILTER_VALUES = Object.values(PROJECT_UNIT_ASSIGN_FILTERS);

// Allowed include options for getAllProjects (?include=projectMilestones,projectFinancialDetails,...)
const ALLOWED_INCLUDES = {
  projectMilestones: { model: db.projectMilestones, as: "projectMilestones" },
  financialDetails: { model: db.projectFinancialDetails, as: "financialDetails" },
  projectFinancialDetails: { model: db.projectFinancialDetails, as: "financialDetails" },
  landDetails: { model: db.projectLandDetails, as: "landDetails" },
  contactDetails: { model: db.projectContactDetails, as: "contactDetails" },
  tenderDetails: { model: db.projectTenderDetails, as: "tenderDetails" },
  contractor: { model: db.contractors, as: "contractor", required: false },
  fundingPartners: { model: db.projectFundingPartners, as: "fundingPartners" },
  unitDetails: { model: db.projectUnitDetails, as: "unitDetails" },
  sector: { model: db.sectors, as: "sector" },
  projectType: { model: db.projectTypes, as: "projectType" },
  district: { 
    model: db.districts, 
    as: "district",
    include: [{ model: db.states, as: "state" }]
  },
  state: { model: db.states, as: "state" },
  block: { model: db.blocks, as: "block" },
};

const getAllProjects = async (includeParam, page = 1, limit = 50) => {
  const include = [];
  const addedAs = new Set();
  if (includeParam && typeof includeParam === "string") {
    const keys = includeParam.split(",").map((k) => k.trim()).filter(Boolean);
    for (const key of keys) {
      const config = ALLOWED_INCLUDES[key];
      if (config && !addedAs.has(config.as)) {
        addedAs.add(config.as);
        include.push(config);
      }
    }
  } else {
    // backward compatibility: default to projectMilestones when no param
    include.push(ALLOWED_INCLUDES.projectMilestones);
  }

  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(limit) || 50));
  const offset = (pageNum - 1) * limitNum;

  const { count, rows } = await projects.findAndCountAll({
    include,
    order: [
      ["createdAt", "DESC"],
      ["updatedAt", "DESC"],
    ],
    limit: limitNum,
    offset,
    distinct: true,  // needed for correct count with associations
  });

  return {
    data: rows,
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum),
    },
  };
};

const getProjectList = async (
  search = "",
  page = 1,
  limit = 100,
  onlyIncludeEligibleAmtProjects = "false",
  stateName = null,
  stateId = null,
  billDate = null,
  amount = null
) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 100);
  const offset = (pageNum - 1) * limitNum;
  const shouldOnlyIncludeEligible = onlyIncludeEligibleAmtProjects === "true";
  const searchPattern = search ? `%${search.trim()}%` : null;

  const where = {};
  const andConditions = [];
  if (searchPattern) {
    where[db.Sequelize.Op.or] = [
      { projectName: { [db.Sequelize.Op.iLike]: searchPattern } },
      { projectUniqueId: { [db.Sequelize.Op.iLike]: searchPattern } }
    ];
  } else {
    // If no search, ensure projectName is not empty
    where.projectName = {
      [db.Sequelize.Op.and]: [
        { [db.Sequelize.Op.ne]: null },
        { [db.Sequelize.Op.ne]: "" },
      ],
    };
  }

  // 1. Drop Project (no need) - Exclude dropped projects case-insensitively
  where.status = {
    [db.Sequelize.Op.or]: [
      { [db.Sequelize.Op.eq]: null },
      { [db.Sequelize.Op.notILike]: '%drop%' }
    ]
  };

  // 2. UC 100% will not come - Exclude projects with 100% UC received
  andConditions.push(
    db.sequelize.literal(
      `("financialDetails"."centralSupport" IS NULL OR "financialDetails"."centralSupport" = 0 OR COALESCE("financialDetails"."totalCentralUcReceived", 0) < "financialDetails"."centralSupport")`
    )
  );

  // 3. If bill date 2026 or equal is before only pmjvk project else all
  if (billDate) {
    const dateParsed = new Date(billDate);
    if (!isNaN(dateParsed.getTime())) {
      const year = dateParsed.getFullYear();
      if (year >= 2026) {
        // Only include PMJVK scheme projects
        const pmjvkScheme = await db.projectSchemes.findOne({
          where: {
            [db.Sequelize.Op.or]: [
              { name: 'PMJVK' },
              { label: 'PMJVK' }
            ]
          }
        });
        if (pmjvkScheme) {
          where.projectSchemeId = pmjvkScheme.Id;
        }
      }
    }
  }

  // 4. Maximum eligibility amount / check with amount
  if (amount && !isNaN(parseFloat(amount))) {
    const amtNum = parseFloat(amount);
    andConditions.push(
      db.sequelize.literal(
        `(("financialDetails"."centralSupport") - (COALESCE("financialDetails"."totalCentralUcReceived", 0) + COALESCE("financialDetails"."total_billed_amount", 0))) >= ${amtNum}`
      )
    );
  } else if (shouldOnlyIncludeEligible) {
    andConditions.push(
      db.sequelize.literal(
        `(("financialDetails"."centralSupport") - (COALESCE("financialDetails"."totalCentralUcReceived", 0) + COALESCE("financialDetails"."total_billed_amount", 0))) > 0`
      )
    );
  }

  if (stateId) {
    where.stateId = stateId;
  }

  // only show approved projects (upstream fix) - support NULL for local DB
  andConditions.push(
    db.sequelize.literal(
      `("projects"."refStatusId" = 1 OR "projects"."refStatusId" IS NULL)`
    )
  );


  if (andConditions.length > 0) {
    where[db.Sequelize.Op.and] = andConditions;
  }

  const { count, rows } = await projects.findAndCountAll({
    attributes: [
      "Id",
      "projectUniqueId",
      [
        db.sequelize.literal(
          `TRIM(REPLACE(REPLACE(REPLACE("projects"."projectName", '_x000D_', ''), chr(13), ''), chr(10), ' '))`
        ),
        "projectName",
      ],
      [
        db.sequelize.literal(
          `(COALESCE("financialDetails"."centralSupport", 0) - (COALESCE("financialDetails"."totalCentralUcReceived", 0) + COALESCE("financialDetails"."total_billed_amount", 0)))`
        ),
        "maxEligibleAmt",
      ],
      [
        db.sequelize.literal(
          `(SELECT b."name" FROM "projectUnitDetails" pud JOIN "blocks" b ON pud."blockId" = b."Id" WHERE pud."projectId" = "projects"."Id" LIMIT 1)`
        ),
        "blockName",
      ],
    ],
    where,
    include: [
      {
        model: db.districts,
        as: "district",
        attributes: ["name"],
        required: !!stateName,
        include: [
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
            required: !!stateName,
            where: stateName ? {
              name: {
                [db.Sequelize.Op.iLike]: `%${stateName.trim()}%`
              }
            } : undefined
          },
        ],
      },
      {
        model: db.financialYears,
        as: "approvalFinancialYear",
        attributes: ["value"],
      },
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: ["centralSupport", "totalCentralUcReceived", "total_billed_amount", "totalProjectCost"],
        required: false,
      },
    ],
    order: [
      [
        db.sequelize.literal(
          `TRIM(REPLACE(REPLACE(REPLACE("projects"."projectName", '_x000D_', ''), chr(13), ''), chr(10), ' '))`
        ),
        "ASC",
      ],
    ],
    limit: limitNum,
    offset,
    distinct: true,
  });

  // Transform to flat structure for backward compatibility
  const data = rows.map((project) => {
    const centralShare = Number(project.financialDetails?.centralSupport || 0);
    const totalCentralUcReceived = Number(project.financialDetails?.totalCentralUcReceived || 0);
    const utilizationPercentage = centralShare > 0
      ? parseFloat(Math.min(100, (totalCentralUcReceived / centralShare) * 100).toFixed(2))
      : 0;

    return {
      Id: project.Id,
      projectName: project.getDataValue("projectName"),
      stateName: project.district?.state?.name || null,
      districtName: project.district?.name || null,
      yearOfApproval: project.approvalFinancialYear?.value || null,
      blockName: project.getDataValue("blockName"),
      projectUniqueId: project.projectUniqueId,
      maxEligibleAmt: project.getDataValue("maxEligibleAmt"),
      totalProjectCost: project.financialDetails?.totalProjectCost || 0,
      utilizationPercentage,
    };
  });

  return {
    data,
    page: pageNum,
    limit: limitNum,
    total: count,
    totalPages: Math.ceil(count / limitNum),
  };
};

const getProjectListV2 = async (
  actorId,
  search = "",
  page = 1,
  limit = 100,
  onlyIncludeEligibleAmtProjects = "false",
  stateName = null,
  stateId = null
) => {
  const currentUser = await db.users.findByPk(actorId, {
    attributes: ["Id", "stateId", "districtId"],
    include: [{ model: db.roles, as: "role", attributes: ["Id", "name", "label"] }],
  });

  if (!currentUser) {
    throw new Error("User not found");
  }

  const currentRoleName = currentUser.role?.label || currentUser.role?.name;
  const allowedCreatorRoleNames =
    ROLE_PROJECT_VISIBILITY[currentRoleName] || [currentRoleName];
  const additionalScopeChecks = ROLE_ADDITIONAL_SCOPE[currentRoleName] || [];

  const creatorRoles = await db.roles.findAll({
    attributes: ["Id"],
    where: {
      [Op.or]: [
        { label: { [Op.in]: allowedCreatorRoleNames } },
        { name: { [Op.in]: allowedCreatorRoleNames } },
      ],
    },
  });
  const allowedCreatorRoleIds = creatorRoles.map((role) => role.Id);

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 100);
  const offset = (pageNum - 1) * limitNum;
  const shouldOnlyIncludeEligible = onlyIncludeEligibleAmtProjects === "true";
  const searchPattern = search ? `%${search.trim()}%` : null;

  const where = {};
  const andConditions = [];
  if (searchPattern) {
    where[db.Sequelize.Op.or] = [
      { projectName: { [db.Sequelize.Op.iLike]: searchPattern } },
      { projectUniqueId: { [db.Sequelize.Op.iLike]: searchPattern } },
    ];
  } else {
    where.projectName = {
      [db.Sequelize.Op.and]: [
        { [db.Sequelize.Op.ne]: null },
        { [db.Sequelize.Op.ne]: "" },
      ],
    };
  }
  if (shouldOnlyIncludeEligible) {
    andConditions.push(
      db.sequelize.literal(
        `(("financialDetails"."centralSupport") - (("financialDetails"."totalCentralUcReceived") + "financialDetails"."total_billed_amount")) > 0`
      )
    );
  }
  if (andConditions.length > 0) {
    where[db.Sequelize.Op.and] = andConditions;
  }
  if (stateId) {
    where.stateId = stateId;
  }

  if (allowedCreatorRoleIds.length > 0) {
    where.createdByRole = { [Op.in]: allowedCreatorRoleIds };
  }
  if (additionalScopeChecks.includes("state")) {
    where.createdByState = currentUser.stateId || null;
  }
  if (additionalScopeChecks.includes("district")) {
    where.createdByDistrict = currentUser.districtId || null;
  }
  if (additionalScopeChecks.includes("same_creator")) {
    where.createdBy = currentUser.Id;
  }

  andConditions.push(
    db.sequelize.literal(
      `EXISTS (SELECT 1 FROM "projectMilestones" pm WHERE pm."projectId" = "projects"."Id")`
    )
  );
  where[db.Sequelize.Op.and] = andConditions;

  const { count, rows } = await projects.findAndCountAll({
    attributes: [
      "Id",
      "projectUniqueId",
      [
        db.sequelize.literal(
          `TRIM(REPLACE(REPLACE(REPLACE("projects"."projectName", '_x000D_', ''), chr(13), ''), chr(10), ' '))`
        ),
        "projectName",
      ],
      [
        db.sequelize.literal(
          `(("financialDetails"."centralSupport") - (("financialDetails"."totalCentralUcReceived") + "financialDetails"."total_billed_amount"))`
        ),
        "maxEligibleAmt",
      ],
      [
        db.sequelize.literal(
          `(SELECT b."name" FROM "projectUnitDetails" pud JOIN "blocks" b ON pud."blockId" = b."Id" WHERE pud."projectId" = "projects"."Id" LIMIT 1)`
        ),
        "blockName",
      ],
    ],
    where,
    include: [
      {
        model: db.districts,
        as: "district",
        attributes: ["name"],
        required: !!stateName,
        include: [
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
            required: !!stateName,
            where: stateName
              ? {
                  name: {
                    [db.Sequelize.Op.iLike]: `%${stateName.trim()}%`,
                  },
                }
              : undefined,
          },
        ],
      },
      {
        model: db.financialYears,
        as: "approvalFinancialYear",
        attributes: ["value"],
      },
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: ["centralSupport", "totalCentralUcReceived", "total_billed_amount"],
        required: shouldOnlyIncludeEligible,
      },
    ],
    order: [
      [
        db.sequelize.literal(
          `TRIM(REPLACE(REPLACE(REPLACE("projects"."projectName", '_x000D_', ''), chr(13), ''), chr(10), ' '))`
        ),
        "ASC",
      ],
    ],
    limit: limitNum,
    offset,
    distinct: true,
  });

  const data = rows.map((project) => ({
    Id: project.Id,
    projectName: project.getDataValue("projectName"),
    stateName: project.district?.state?.name || null,
    districtName: project.district?.name || null,
    yearOfApproval: project.approvalFinancialYear?.value || null,
    blockName: project.getDataValue("blockName"),
    projectUniqueId: project.projectUniqueId,
    maxEligibleAmt: project.getDataValue("maxEligibleAmt"),
  }));

  return {
    data,
    page: pageNum,
    limit: limitNum,
    total: count,
    totalPages: Math.ceil(count / limitNum),
  };
};

const getIncompleteProjectsByStateId = async (stateId) => {
  const where = {
    status: {
      [db.Sequelize.Op.notIn]: ['Complete', 'Completed']
    }
  };

  if (stateId) {
    where.stateId = stateId;
  }

  const rows = await projects.findAll({
    attributes: [
      "Id",
      "projectUniqueId",
      [
        db.sequelize.literal(
          `TRIM(REPLACE(REPLACE(REPLACE("projects"."projectName", '_x000D_', ''), chr(13), ''), chr(10), ' '))`
        ),
        "projectName",
      ],
      [
        db.sequelize.literal(
          `(SELECT b."name" FROM "projectUnitDetails" pud JOIN "blocks" b ON pud."blockId" = b."Id" WHERE pud."projectId" = "projects"."Id" LIMIT 1)`
        ),
        "blockName",
      ],
    ],
    where,
    include: [
      {
        model: db.districts,
        as: "district",
        attributes: ["name"],
        include: [
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
          },
        ],
      },
      {
        model: db.financialYears,
        as: "approvalFinancialYear",
        attributes: ["value"],
      },
    ],
    order: [
      [
        db.sequelize.literal(
          `TRIM(REPLACE(REPLACE(REPLACE("projects"."projectName", '_x000D_', ''), chr(13), ''), chr(10), ' '))`
        ),
        "ASC",
      ],
    ],
  });

  // Transform to match the requested output format
  return rows.map((project) => ({
    Id: project.Id,
    projectName: project.getDataValue("projectName"),
    stateName: project.district?.state?.name || null,
    districtName: project.district?.name || null,
    yearOfApproval: project.approvalFinancialYear?.value || null,
    blockName: project.getDataValue("blockName"),
    projectUniqueId: project.projectUniqueId,
  }));
};

const getMilestoneList = async ({
  page = 1,
  limit = 10,
  search = "",
  projectId,
  status,
  stateId,
  districtId,
} = {}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 10);
  const offset = (pageNum - 1) * limitNum;

  const where = {};
  const projectWhere = {};

  // Direct filters on projectMilestones
  if (projectId) {
    where.projectId = projectId;
  }
  if (status) {
    where.status = { [db.Sequelize.Op.iLike]: `%${status.trim()}%` };
  }

  // Filters via project table
  if (stateId) {
    projectWhere.stateId = stateId;
  }
  if (districtId) {
    projectWhere.districtId = districtId;
  }

  // Search logic
  if (search && search.trim() !== "") {
    const searchPattern = `%${search.trim()}%`;
    where[db.Sequelize.Op.or] = [
      { milestoneName: { [db.Sequelize.Op.iLike]: searchPattern } },
      { milestoneDescription: { [db.Sequelize.Op.iLike]: searchPattern } },
      { "$project.projectName$": { [db.Sequelize.Op.iLike]: searchPattern } },
      { "$project.projectUniqueId$": { [db.Sequelize.Op.iLike]: searchPattern } },
    ];
  }

  const { count, rows } = await db.projectMilestones.findAndCountAll({
    where,
    include: [
      {
        model: db.projects,
        where: Object.keys(projectWhere).length > 0 ? projectWhere : undefined,
        attributes: ["Id", "projectName", "projectUniqueId", "stateId", "districtId"],
        include: [
          {
            model: db.districts,
            as: "district",
            attributes: ["name"],
          },
          {
            model: db.states,
            as: "state",
            attributes: ["name"],
          },
        ],
      },
      {
        model: db.attachments,
        as: "attachments",
        required: false,
        where: { entityType: "PROJECT_MILESTONE" },
      },
    ],
    order: [
      ["createdAt", "DESC"],
      ["milestoneTargetDate", "ASC"],
    ],
    limit: limitNum,
    offset,
    distinct: true,
    subQuery: false,
  });

  return {
    data: rows,
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum),
    },
  };
};

const pickDefined = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

const upsertOneToOneByProject = async (Model, projectId, fields, actorId, transaction) => {
  const data = pickDefined({ ...fields, updatedBy: actorId });
  const fieldKeys = Object.keys(data).filter((k) => k !== "updatedBy");
  if (fieldKeys.length === 0) return null;

  const existing = await Model.findOne({ where: { projectId }, transaction });
  if (existing) {
    await Model.update(data, { where: { Id: existing.Id }, transaction });
    return existing.Id;
  }

  const created = await Model.create(
    { ...data, projectId, createdBy: actorId, updatedBy: actorId },
    { transaction }
  );
  return created.Id;
};

const upsertOneToManyItems = async (Model, projectId, items, actorId, transaction) => {
  if (!Array.isArray(items)) return;

  const existingRows = await Model.findAll({ where: { projectId }, transaction });
  const existingIds = new Set(existingRows.map((row) => row.Id));
  const payloadIds = new Set(items.filter((item) => item.Id).map((item) => item.Id));

  const idsToDelete = existingRows
    .filter((row) => !payloadIds.has(row.Id))
    .map((row) => row.Id);
  if (idsToDelete.length > 0) {
    await Model.destroy({ where: { Id: idsToDelete }, transaction });
  }

  for (const item of items) {
    const { Id, ...rest } = item;
    const data = pickDefined(rest);
    if (Id) {
      if (!existingIds.has(Id)) {
        throw new Error(`Invalid ${Model.name} id for this project`);
      }
      await Model.update(
        { ...data, updatedBy: actorId },
        { where: { Id }, transaction }
      );
    } else {
      await Model.create(
        { ...data, projectId, createdBy: actorId, updatedBy: actorId },
        { transaction }
      );
    }
  }
};

const upsertProjectAttachments = async (projectId, items, actorId, transaction) => {
  if (!Array.isArray(items)) return;

  const entityType = "PROJECT";
  const existingRows = await db.attachments.findAll({
    where: { entityId: projectId, entityType },
    transaction,
  });
  const existingIds = new Set(existingRows.map((row) => row.Id));
  const payloadIds = new Set(items.filter((item) => item.Id).map((item) => item.Id));

  const idsToDelete = existingRows
    .filter((row) => !payloadIds.has(row.Id))
    .map((row) => row.Id);
  if (idsToDelete.length > 0) {
    await db.attachments.destroy({ where: { Id: idsToDelete }, transaction });
  }

  for (const item of items) {
    const { Id, entityId: _entityId, entityType: _entityType, ...rest } = item;
    const data = pickDefined({ ...rest, updatedBy: actorId });

    if (Id) {
      if (!existingIds.has(Id)) {
        throw new Error("Invalid attachment id for this project");
      }
      await db.attachments.update(data, { where: { Id }, transaction });
    } else {
      await db.attachments.create(
        {
          ...data,
          entityId: projectId,
          entityType,
          createdBy: actorId,
          updatedBy: actorId,
        },
        { transaction }
      );
    }
  }
};

const upsertEntityAttachments = async (
  entityId,
  entityType,
  items,
  actorId,
  transaction
) => {
  if (!Array.isArray(items)) return;

  const existingRows = await db.attachments.findAll({
    where: { entityId, entityType },
    transaction,
  });
  const existingIds = new Set(existingRows.map((row) => row.Id));
  const payloadIds = new Set(items.filter((item) => item.Id).map((item) => item.Id));

  const idsToDelete = existingRows
    .filter((row) => !payloadIds.has(row.Id))
    .map((row) => row.Id);
  if (idsToDelete.length > 0) {
    await db.attachments.destroy({ where: { Id: idsToDelete }, transaction });
  }

  for (const item of items) {
    const { Id, entityId: _entityId, entityType: _entityType, ...rest } = item;
    const data = pickDefined({ ...rest, updatedBy: actorId });

    if (Id) {
      if (!existingIds.has(Id)) {
        throw new Error(`Invalid attachment id for ${entityType}`);
      }
      await db.attachments.update(data, { where: { Id }, transaction });
    } else {
      await db.attachments.create(
        {
          ...data,
          entityId,
          entityType,
          createdBy: actorId,
          updatedBy: actorId,
        },
        { transaction }
      );
    }
  }
};

const bulkCreateEntityDocuments = async (
  entityId,
  entityType,
  documentItems,
  actorId,
  transaction
) => {
  const items = Array.isArray(documentItems) ? documentItems : [];
  if (items.length === 0) return;

  const documentRows = items.map((document) => ({
    Id: genrateUUI(),
    documentType: document.documentType ?? null,
    signerName: document.signerName ?? null,
    signerDesignation: document.signerDesignation ?? null,
    entityType,
    entityId,
  }));

  await db.documents.bulkCreate(documentRows, { transaction });

  const attachmentRows = [];
  items.forEach((document, index) => {
    const documentId = documentRows[index]?.Id;
    if (!documentId || !Array.isArray(document.attachments)) return;

    for (const attachment of document.attachments) {
      attachmentRows.push({
        Id: genrateUUI(),
        entityId: documentId,
        entityType: "DOCUMENT",
        attachmentType: attachment.attachmentType ?? null,
        name: attachment.name ?? null,
        path: attachment.path,
        createdBy: actorId,
        updatedBy: actorId,
      });
    }
  });

  if (attachmentRows.length > 0) {
    await db.attachments.bulkCreate(attachmentRows, { transaction });
  }
};

const replaceEntityDocuments = async (
  entityId,
  entityType,
  documentItems,
  actorId,
  transaction
) => {
  const existingDocs = await db.documents.findAll({
    where: { entityId, entityType },
    attributes: ["Id"],
    transaction,
  });
  const existingDocIds = existingDocs.map((doc) => doc.Id);

  if (existingDocIds.length > 0) {
    await db.attachments.destroy({
      where: {
        entityId: { [Op.in]: existingDocIds },
        entityType: "DOCUMENT",
      },
      transaction,
    });
    await db.documents.destroy({
      where: { Id: { [Op.in]: existingDocIds } },
      transaction,
    });
  }

  await bulkCreateEntityDocuments(
    entityId,
    entityType,
    documentItems,
    actorId,
    transaction
  );
};

const maybeRegenerateProjectUniqueId = async (
  project,
  { districtId, sectorId, baseFinancialYearId },
  transaction
) => {
  const nextDistrictId =
    districtId !== undefined ? districtId : project.districtId;
  const nextSectorId = sectorId !== undefined ? sectorId : project.sectorId;

  let nextBaseFyId = baseFinancialYearId;
  if (nextBaseFyId === undefined) {
    const financial = await db.projectFinancialDetails.findOne({
      where: { projectId: project.Id },
      transaction,
    });
    nextBaseFyId = financial?.baseFinancialYearId;
  }

  if (!nextDistrictId || !nextSectorId || !nextBaseFyId) return null;

  const districtChanged =
    districtId !== undefined && districtId !== project.districtId;
  const sectorChanged = sectorId !== undefined && sectorId !== project.sectorId;

  let baseFyChanged = false;
  if (baseFinancialYearId !== undefined) {
    const financial = await db.projectFinancialDetails.findOne({
      where: { projectId: project.Id },
      transaction,
    });
    baseFyChanged = baseFinancialYearId !== financial?.baseFinancialYearId;
  }

  if (!districtChanged && !sectorChanged && !baseFyChanged) return null;

  return generateProjectUniqueId(
    nextDistrictId,
    nextSectorId,
    nextBaseFyId,
    transaction
  );
};

const saveProjectOverviewSection = async (project, payload, actorId, transaction) => {
  const {
    unitDetails,
    beneficiaryDetail,
    otherInfoJson,
    ...projectFields
  } = payload;

  const projectUpdate = pickDefined({
    projectName: projectFields.projectName,
    districtId: projectFields.districtId,
    sectorId: projectFields.sectorId,
    projectTypeId: projectFields.projectTypeId,
    projectSubTypeId: projectFields.projectSubTypeId,
    infrastructureType: projectFields.infrastructureType,
    beneficiaryDetail: beneficiaryDetail,
    likelyNumberOfBeneficaries: projectFields.likelyNumberOfBeneficaries,
    likelyNumberOfEmployeementGenerated: projectFields.likelyNumberOfEmployeementGenerated,
    otherInfoJson,
    updatedBy: actorId,
  });

  const projectUniqueId = await maybeRegenerateProjectUniqueId(
    project,
    {
      districtId: projectFields.districtId,
      sectorId: projectFields.sectorId,
    },
    transaction
  );
  if (projectUniqueId) {
    projectUpdate.projectUniqueId = projectUniqueId;
  }

  if (Object.keys(projectUpdate).length > 1) {
    await projects.update(projectUpdate, {
      where: { Id: project.Id },
      transaction,
    });
  }

  await upsertOneToManyItems(
    db.projectUnitDetails,
    project.Id,
    unitDetails,
    actorId,
    transaction
  );
};

const saveFinancialAndPlanningSection = async (
  project,
  payload,
  actorId,
  transaction
) => {
  const {
    totalProjectCost,
    baseFinancialYearId,
    centralSupport,
    stateSupport,
    isLandAvailable,
    isLandInPossession,
    landOwnedBy,
    landArea,
    landAreaUnitId,
    landRemAcqPercent,
    likelyDatePendingLandAcq,
    isFreeFromEncumrance,
    isDisputedLand,
    projectStartDate,
    projectEndDate,
    milestoneDetails,
    attachments,
  } = payload;

  const financialFields = pickDefined({
    totalProjectCost,
    baseFinancialYearId,
    centralSupport,
    stateSupport,
  });
  await upsertOneToOneByProject(
    db.projectFinancialDetails,
    project.Id,
    financialFields,
    actorId,
    transaction
  );

  const landFields = pickDefined({
    isLandAvailable,
    isLandInPossession,
    landOwnedBy,
    landArea,
    landAreaUnitId,
    landRemAcqPercent,
    likelyDatePendingLandAcq,
    isFreeFromEncumrance,
    isDisputedLand,
  });
  await upsertOneToOneByProject(
    db.projectLandDetails,
    project.Id,
    landFields,
    actorId,
    transaction
  );

  const projectUpdate = pickDefined({
    projectStartDate,
    projectEndDate,
    updatedBy: actorId,
  });

  const projectUniqueId = await maybeRegenerateProjectUniqueId(
    project,
    {
      baseFinancialYearId,
    },
    transaction
  );
  if (projectUniqueId) {
    projectUpdate.projectUniqueId = projectUniqueId;
  }

  if (Object.keys(projectUpdate).length > 1) {
    await projects.update(projectUpdate, {
      where: { Id: project.Id },
      transaction,
    });
  }

  await upsertOneToManyItems(
    db.projectMilestones,
    project.Id,
    milestoneDetails,
    actorId,
    transaction
  );
  await upsertProjectAttachments(project.Id, attachments, actorId, transaction);
};

const saveDocumentsAndContactSection = async (
  project,
  payload,
  actorId,
  transaction
) => {
  const {
    documents,
    contactPersonName,
    contactPersonEmail,
    contactPhone,
    contactPersonDesignation,
  } = payload;

  if (documents !== undefined) {
    await replaceEntityDocuments(
      project.Id,
      "PROJECT",
      documents,
      actorId,
      transaction
    );
  }

  const contactFields = pickDefined({
    contactPersonName,
    contactPersonEmail,
    contactPhone,
    contactPersonDesignation,
  });

  await upsertOneToOneByProject(
    db.projectContactDetails,
    project.Id,
    contactFields,
    actorId,
    transaction
  );
};

const saveProjectSection = async (projectId, section, payload, actorId) => {
  const transaction = await db.sequelize.transaction();

  try {
    const project = await projects.findByPk(projectId, { transaction });
    if (!project) {
      throw new Error("Project not found");
    }

    switch (section) {
      case "PROJECT_OVERVIEW":
        await saveProjectOverviewSection(project, payload, actorId, transaction);
        break;
      case "FINANCIAL_AND_PLANNING":
        await saveFinancialAndPlanningSection(
          project,
          payload,
          actorId,
          transaction
        );
        break;
      case "DOCUMENTS_AND_CONTACT":
        await saveDocumentsAndContactSection(
          project,
          payload,
          actorId,
          transaction
        );
        break;
      default:
        throw new Error(`Unsupported section: ${section}`);
    }

    await transaction.commit();
    return { Id: projectId, section };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const createProjectDocument = async (payload, actorId) => {
  const transaction = await db.sequelize.transaction();

  try {
    const {
      projectId,
      attachments,
      entityId: _entityId,
      entityType: _entityType,
      ...documentPayload
    } = payload || {};

    if (!projectId) {
      throw new Error("projectId is required");
    }

    const project = await projects.findByPk(projectId, { transaction });
    if (!project) {
      throw new Error("Project not found");
    }

    const documentData = pickDefined({
      ...documentPayload,
      entityId: projectId,
      entityType: "PROJECT",
    });

    const createdDocument = await db.documents.create(documentData, { transaction });

    await upsertEntityAttachments(
      createdDocument.Id,
      "DOCUMENT",
      attachments,
      actorId,
      transaction
    );

    await transaction.commit();
    return createdDocument;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const resolveCreatorRoleKey = (role) => {
  if (!role?.name) return null;
  if (ALLOWED_INIT_CREATOR_ROLES.includes(role.name)) {
    return role.name;
  }
  return null;
};

const initProject = async (actorId) => {
  const transaction = await db.sequelize.transaction();

  try {
    const user = await db.users.findByPk(actorId, {
      attributes: ["Id", "roleId", "districtId", "stateId"],
      include: [{ model: db.roles, as: "role", attributes: ["Id", "name"] }],
      transaction,
    });

    const creatorRoleKey = resolveCreatorRoleKey(user?.role);
    if (!creatorRoleKey) {
      const error = new Error(
        "Only District, State, CGO, or Implementing Agency roles can initialize a project"
      );
      error.statusCode = 403;
      throw error;
    }

    const approvalPipeline = APPROVAL_PIPELINE_TEMPLATES[creatorRoleKey];

    const project = await projects.create(
      {
        createdBy: actorId,
        updatedBy: actorId,
        createdByRole: user?.roleId || null,
        createdByDistrict: user?.districtId || null,
        createdByState: user?.stateId || null,
        approvalPipeline,
        currentLevelIndex: 0,
        currentLevelStatus: "DRAFT",
      },
      { transaction }
    );

    await db.projectFinancialDetails.create(
      {
        projectId: project.Id,
        createdBy: actorId,
        updatedBy: actorId,
      },
      { transaction }
    );

    await transaction.commit();
    return { Id: project.Id };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const submitProject = async (projectId, actorId, remarks) => {
  const transaction = await db.sequelize.transaction();

  try {
    const user = await db.users.findByPk(actorId, {
      attributes: ["Id", "roleId"],
      include: [{ model: db.roles, as: "role", attributes: ["name", "Id"] }],
      transaction,
    });

    if (!ALLOWED_SUBMIT_ROLES.includes(user?.role?.name)) {
      const error = new Error(
        "Only District, Implementing Agency, Line Ministry, or Ministry roles can submit a project"
      );
      error.statusCode = 403;
      throw error;
    }

    const project = await projects.findByPk(projectId, {
      attributes: [
        "Id",
        "approvalPipeline",
        "currentLevelIndex",
        "currentLevelStatus",
      ],
      transaction,
    });
    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      throw error;
    }

    const pipeline = project.approvalPipeline;
    const levelIndex = project.currentLevelIndex ?? 0;
    const previousStatus = project.currentLevelStatus;
    const currentLevelRoles = Array.isArray(pipeline?.[levelIndex])
      ? pipeline[levelIndex]
      : [];

    if (!currentLevelRoles.includes(user.role.name)) {
      const error = new Error(
        "Project is not at your approval level"
      );
      error.statusCode = 403;
      throw error;
    }

    const nextLevelIndex = levelIndex + 1;
    if (!Array.isArray(pipeline) || nextLevelIndex >= pipeline.length) {
      const error = new Error(
        "Project cannot be submitted beyond the final approval level"
      );
      error.statusCode = 400;
      throw error;
    }

    await projects.update(
      {
        currentLevelIndex: nextLevelIndex,
        currentLevelStatus: "PENDING_REVIEW",
        updatedBy: actorId,
        ...buildLastRemarkUpdate(remarks),
      },
      { where: { Id: projectId }, transaction }
    );

    await recordProjectApprovalChange({
      projectId,
      action: "SUBMIT",
      levelIndex,
      previousStatus,
      newStatus: "PENDING_REVIEW",
      remarks,
      actorId,
      actorRoleId: user.roleId ?? user.role?.Id ?? null,
      transaction,
    });

    await transaction.commit();

    return {
      Id: projectId,
      currentLevelIndex: nextLevelIndex,
      currentLevelStatus: "PENDING_REVIEW",
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const approveOrRejectProject = async (
  projectId,
  payload,
  actorId,
  transaction = null
) => {
  const { action, remarks } = payload || {};

  if (!APPROVE_REJECT_ACTIONS.includes(action)) {
    const error = new Error('action must be "APPROVED" or "REJECTED"');
    error.statusCode = 400;
    throw error;
  }

  const user = await db.users.findByPk(actorId, {
    attributes: ["Id", "roleId"],
    include: [{ model: db.roles, as: "role", attributes: ["name", "Id"] }],
    transaction,
  });

  if (!ALLOWED_APPROVE_REJECT_ROLES.includes(user?.role?.name)) {
    const error = new Error(
      "Only Line Ministry or Ministry roles can approve or reject a project"
    );
    error.statusCode = 403;
    throw error;
  }

  const project = await projects.findByPk(projectId, {
    attributes: [
      "Id",
      "approvalPipeline",
      "currentLevelIndex",
      "currentLevelStatus",
    ],
    transaction,
  });
  if (!project) {
    const error = new Error("Project not found");
    error.statusCode = 404;
    throw error;
  }

  const pipeline = project.approvalPipeline;
  const levelIndex = project.currentLevelIndex ?? 0;
  const previousStatus = project.currentLevelStatus;
  const currentLevelRoles = Array.isArray(pipeline?.[levelIndex])
    ? pipeline[levelIndex]
    : [];

  if (!currentLevelRoles.includes(user.role.name)) {
    const error = new Error("Project is not at your approval level");
    error.statusCode = 403;
    throw error;
  }

  await projects.update(
    {
      currentLevelStatus: action,
      updatedBy: actorId,
      ...buildLastRemarkUpdate(remarks),
    },
    { where: { Id: projectId }, transaction }
  );

  await recordProjectApprovalChange({
    projectId,
    action,
    levelIndex,
    previousStatus,
    newStatus: action,
    remarks,
    actorId,
    actorRoleId: user.roleId ?? user.role?.Id ?? null,
    transaction,
  });

  return {
    Id: projectId,
    currentLevelIndex: levelIndex,
    currentLevelStatus: action,
  };
};

const sendForFinancialPlanning = async (projectId, actorId, remarks) => {
  const transaction = await db.sequelize.transaction();

  try {
    const approveResult = await approveOrRejectProject(
      projectId,
      { action: "APPROVED", remarks },
      actorId,
      transaction
    );

    await projects.update(
      {
        financialPlanningEnabled: true,
        updatedBy: actorId,
      },
      { where: { Id: projectId }, transaction }
    );

    await transaction.commit();

    return {
      ...approveResult,
      financialPlanningEnabled: true,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const saveFinancialPlanning = async (payload, actorId) => {
  const { projectId, financialPlanning } = payload || {};

  if (!projectId) {
    const error = new Error("projectId is required");
    error.statusCode = 400;
    throw error;
  }

  if (financialPlanning === undefined) {
    const error = new Error("financialPlanning is required");
    error.statusCode = 400;
    throw error;
  }

  const user = await db.users.findByPk(actorId, {
    attributes: ["Id"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
  });

  if (!ALLOWED_SAVE_FINANCIAL_PLANNING_ROLES.includes(user?.role?.name)) {
    const error = new Error(
      "Only State or CGO roles can save financial planning"
    );
    error.statusCode = 403;
    throw error;
  }

  const project = await projects.findByPk(projectId, {
    attributes: ["Id", "financialPlanningEnabled"],
  });
  if (!project) {
    const error = new Error("Project not found");
    error.statusCode = 404;
    throw error;
  }

  if (!project.financialPlanningEnabled) {
    const error = new Error(
      "Financial planning is not enabled for this project"
    );
    error.statusCode = 400;
    throw error;
  }

  const financialDetails = await db.projectFinancialDetails.findOne({
    where: { projectId },
    attributes: ["Id"],
  });
  if (!financialDetails) {
    const error = new Error("Project financial details not found");
    error.statusCode = 404;
    throw error;
  }

  await db.projectFinancialDetails.update(
    {
      financialPlanning,
      updatedBy: actorId,
    },
    { where: { Id: financialDetails.Id } }
  );

  return {
    projectId,
    financialPlanning,
  };
};

const submitProjectBatch = async (payload, actorId) => {
  const transaction = await db.sequelize.transaction();

  try {
    const { projects: projectItems = [], documents: documentItems = [], remarks } =
      payload || {};

    if (!Array.isArray(projectItems) || projectItems.length === 0) {
      const error = new Error("At least one project is required");
      error.statusCode = 400;
      throw error;
    }

    const projectIds = projectItems.map((item) => item?.Id).filter(Boolean);
    if (projectIds.length !== projectItems.length) {
      const error = new Error("Each project must include an Id");
      error.statusCode = 400;
      throw error;
    }

    if (new Set(projectIds).size !== projectIds.length) {
      const error = new Error("Duplicate project Ids are not allowed");
      error.statusCode = 400;
      throw error;
    }

    const priorityByProjectId = new Map(
      projectItems.map((item) => [item.Id, item.priorityString ?? null])
    );

    const user = await db.users.findByPk(actorId, {
      attributes: ["Id", "stateId", "roleId"],
      include: [{ model: db.roles, as: "role", attributes: ["name", "Id"] }],
      transaction,
    });

    const roleName = user?.role?.name;
    if (!ALLOWED_BATCH_SUBMIT_ROLES.includes(roleName)) {
      const error = new Error(
        "Only CGO or State roles can submit projects as a batch"
      );
      error.statusCode = 403;
      throw error;
    }

    if (!user?.stateId) {
      const error = new Error("Actor stateId is required to create a batch");
      error.statusCode = 400;
      throw error;
    }

    const dbProjects = await projects.findAll({
      where: { Id: { [Op.in]: projectIds } },
      attributes: [
        "Id",
        "approvalPipeline",
        "currentLevelIndex",
        "currentLevelStatus",
      ],
      transaction,
    });

    if (dbProjects.length !== projectIds.length) {
      const error = new Error("One or more projects were not found");
      error.statusCode = 404;
      throw error;
    }

    for (const project of dbProjects) {
      const pipeline = project.approvalPipeline;
      const levelIndex = project.currentLevelIndex ?? 0;
      const currentLevelRoles = Array.isArray(pipeline?.[levelIndex])
        ? pipeline[levelIndex]
        : [];

      if (!currentLevelRoles.includes(roleName)) {
        const error = new Error(
          "One or more projects are not at your approval level"
        );
        error.statusCode = 403;
        throw error;
      }

      const nextLevelIndex = levelIndex + 1;
      if (!Array.isArray(pipeline) || nextLevelIndex >= pipeline.length) {
        const error = new Error(
          "One or more projects cannot be submitted beyond the final approval level"
        );
        error.statusCode = 400;
        throw error;
      }
    }

    const state = await db.states.findByPk(user.stateId, {
      attributes: ["Id", "shortName"],
      transaction,
    });

    if (!state) {
      const error = new Error("Actor state not found");
      error.statusCode = 404;
      throw error;
    }

    if (!state.shortName) {
      const error = new Error("State short name is required to create a batch");
      error.statusCode = 400;
      throw error;
    }

    const financialYearStart = getCurrentFinancialYearStart();
    const existingBatchCount = await db.projectBatches.count({
      where: {
        stateId: user.stateId,
        financialYearStart,
      },
      transaction,
    });
    const sequenceNumber = formatBatchSequenceNumber(existingBatchCount);
    const slug = buildBatchSlug(
      state.shortName,
      financialYearStart,
      sequenceNumber
    );

    const batch = await db.projectBatches.create(
      {
        stateId: user.stateId,
        financialYearStart,
        slug,
      },
      { transaction }
    );

    const projectUpdateRows = dbProjects.map((project) => {
      const levelIndex = project.currentLevelIndex ?? 0;
      return {
        Id: project.Id,
        batchId: batch.Id,
        priorityString: priorityByProjectId.get(project.Id),
        currentLevelIndex: levelIndex + 1,
        currentLevelStatus: "PENDING_REVIEW",
        updatedBy: actorId,
      };
    });

    await Promise.all(
      projectUpdateRows.map((row) =>
        projects.update(
          {
            batchId: row.batchId,
            priorityString: row.priorityString,
            currentLevelIndex: row.currentLevelIndex,
            currentLevelStatus: row.currentLevelStatus,
            updatedBy: row.updatedBy,
            ...buildLastRemarkUpdate(remarks),
          },
          { where: { Id: row.Id }, transaction }
        )
      )
    );

    const actorRoleId = user.roleId ?? user.role?.Id ?? null;
    await db.projectApprovalLogs.bulkCreate(
      dbProjects.map((project) => {
        const levelIndex = project.currentLevelIndex ?? 0;
        return {
          Id: genrateUUI(),
          projectId: project.Id,
          action: "BATCH_SUBMIT",
          levelIndex,
          previousStatus: project.currentLevelStatus,
          newStatus: "PENDING_REVIEW",
          remarks: remarks ?? null,
          actorId,
          actorRoleId,
          batchId: batch.Id,
          createdBy: actorId,
          updatedBy: actorId,
        };
      }),
      { transaction }
    );

    await bulkCreateEntityDocuments(
      batch.Id,
      "PROJECT_BATCH",
      documentItems,
      actorId,
      transaction
    );

    await transaction.commit();

    return {
      Id: batch.Id,
      slug: batch.slug,
      stateId: batch.stateId,
      financialYearStart: batch.financialYearStart,
      projectIds,
      documentCount: Array.isArray(documentItems) ? documentItems.length : 0,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const assignProjectUnitOfficer = async ({
  projectUnitDetailIds,
  officerId,
  officerType,
  remarks = null,
  actorId = null,
}) => {
  if (!PROJECT_UNIT_OFFICER_TYPE_VALUES.includes(officerType)) {
    const error = new Error(
      `Invalid officerType. Allowed values: ${PROJECT_UNIT_OFFICER_TYPE_VALUES.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }

  const unitIds = Array.isArray(projectUnitDetailIds)
    ? [...new Set(projectUnitDetailIds.filter(Boolean))]
    : [];

  if (unitIds.length === 0) {
    const error = new Error("projectUnitDetailIds must be a non-empty array");
    error.statusCode = 400;
    throw error;
  }

  const transaction = await db.sequelize.transaction();
  try {
    const projectUnits = await db.projectUnitDetails.findAll({
      where: { Id: unitIds },
      attributes: ["Id"],
      transaction,
    });
    if (projectUnits.length !== unitIds.length) {
      const foundIds = new Set(projectUnits.map((unit) => unit.Id));
      const missingIds = unitIds.filter((id) => !foundIds.has(id));
      const error = new Error(
        `Project unit detail not found for Id(s): ${missingIds.join(", ")}`
      );
      error.statusCode = 404;
      throw error;
    }

    const officer = await db.users.findByPk(officerId, { transaction });
    if (!officer) {
      const error = new Error("Officer user not found");
      error.statusCode = 404;
      throw error;
    }

    await db.projectUnitOfficers.update(
      { isActive: false, updatedBy: actorId },
      {
        where: {
          projectUnitId: unitIds,
          officerType,
          isActive: true,
        },
        transaction,
      }
    );

    const payload = unitIds.map((projectUnitDetailId) => ({
      projectUnitId: projectUnitDetailId,
      officerId,
      officerType,
      remarks,
      isActive: true,
      createdBy: actorId,
      updatedBy: actorId,
    }));

    const assignments = await db.projectUnitOfficers.bulkCreate(payload, {
      transaction,
      returning: true,
    });

    await transaction.commit();
    return assignments;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const getProjectDynamicFields = async (
  sectorId,
  projectTypeId,
  projectSubTypeId
) => {
  const where = {
    sectorId,
    projectTypeId,
  };

  if (projectSubTypeId) {
    where.projectSubTypeId = projectSubTypeId;
  } else {
    where.projectSubTypeId = { [Op.is]: null };
  }

  return db.projectDynamicFields.findAll({
    where,
    order: [["fieldName", "ASC"]],
  });
}

const getProjectUnitsWithActiveOfficers = async ({
  projectId,
  page = 1,
  limit = 10,
  search = "",
  assignFilter = PROJECT_UNIT_ASSIGN_FILTERS.ALL,
} = {}) => {
  if (!PROJECT_UNIT_ASSIGN_FILTER_VALUES.includes(assignFilter)) {
    const error = new Error(
      `Invalid assignFilter. Allowed values: ${PROJECT_UNIT_ASSIGN_FILTER_VALUES.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
  const offset = (pageNum - 1) * limitNum;
  const andConditions = [{ projectId }];

  if (search && String(search).trim() !== "") {
    const searchPattern = `%${String(search).trim()}%`;
    andConditions.push({
      [db.Sequelize.Op.or]: [
      { unitCode: { [db.Sequelize.Op.iLike]: searchPattern } },
      { titleOrProjectName: { [db.Sequelize.Op.iLike]: searchPattern } },
      ],
    });
  }

  const districtAssignedExists = `EXISTS (
    SELECT 1
    FROM "projectUnitOfficers" puo_da
    WHERE puo_da."projectUnitId" = "projectUnitDetails"."Id"
      AND puo_da."officerType" = '${PROJECT_UNIT_OFFICER_TYPES.DISTRICT_OFFICER}'
      AND puo_da."isActive" = true
  )`;
  const fieldAssignedExists = `EXISTS (
    SELECT 1
    FROM "projectUnitOfficers" puo_fa
    WHERE puo_fa."projectUnitId" = "projectUnitDetails"."Id"
      AND puo_fa."officerType" = '${PROJECT_UNIT_OFFICER_TYPES.FIELD_OFFICER}'
      AND puo_fa."isActive" = true
  )`;

  if (assignFilter === PROJECT_UNIT_ASSIGN_FILTERS.DISTRICT_OFFICER_ASSIGNED) {
    andConditions.push(db.sequelize.literal(districtAssignedExists));
  } else if (assignFilter === PROJECT_UNIT_ASSIGN_FILTERS.DISTRICT_OFFICER_UNASSIGNED) {
    andConditions.push(db.sequelize.literal(`NOT (${districtAssignedExists})`));
  } else if (assignFilter === PROJECT_UNIT_ASSIGN_FILTERS.FIELD_OFFICER_ASSIGNED) {
    andConditions.push(db.sequelize.literal(fieldAssignedExists));
  } else if (assignFilter === PROJECT_UNIT_ASSIGN_FILTERS.FIELD_OFFICER_UNASSIGNED) {
    andConditions.push(db.sequelize.literal(`NOT (${fieldAssignedExists})`));
  } else if (assignFilter === PROJECT_UNIT_ASSIGN_FILTERS.BOTH_OFFICER_ASSIGNED) {
    andConditions.push(
      db.sequelize.literal(`(${districtAssignedExists}) AND (${fieldAssignedExists})`)
    );
  } else if (assignFilter === PROJECT_UNIT_ASSIGN_FILTERS.BOTH_OFFICER_UNASSIGNED) {
    andConditions.push(
      db.sequelize.literal(`NOT (${districtAssignedExists}) AND NOT (${fieldAssignedExists})`)
    );
  }

  const { count, rows } = await db.projectUnitDetails.findAndCountAll({
    where: {
      [db.Sequelize.Op.and]: andConditions,
    },
    attributes: [
      "Id",
      "projectId",
      "unitId",
      ["titleOrProjectName", "unitName"],
      "lat",
      "lng",
      "unitCost",
      "noOfUnitsCompleted",
      "noOfUnitsWorkInProgress",
      "noOfUnitsNotStarted",
      "noOfUnitsFunctional",
      "noOfUnitsCompletedNotFunctional",
      "unitCode",
      "createdAt",
      "updatedAt",
    ],
    include: [
      {
        model: db.projectUnitOfficers,
        as: "officers",
        required: false,
        where: { isActive: true },
        include: [
          {
            model: db.users,
            as: "officer",
            attributes: [
              "Id",
              "name",
              "firstName",
              "lastName",
              "email",
              "phoneNumber",
              "designation",
              "createdAt",
              "updatedAt",
              "roleId",
              "username",
              "stateId",
              "districtId",
              "alternateEmailId",
              "isActive",
            ],
            required: false,
            include: [
              {
                model: db.roles,
                as: "role",
                attributes: ["Id", "name", "label", "description"],
                required: false,
              },
            ],
          },
        ],
      },
    ],
    order: [
      ["createdAt", "ASC"],
      [{ model: db.projectUnitOfficers, as: "officers" }, "createdAt", "DESC"],
    ],
    limit: limitNum,
    offset,
    distinct: true,
  });

  return {
    data: rows,
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum),
    },
  };
};

const getProjectUnitAssignmentGroups = async (projectId) => {
  const assignments = await db.projectUnitOfficers.findAll({
    where: { isActive: true },
    include: [
      {
        model: db.users,
        as: "officer",
        required: false,
        attributes: [
          "Id",
          "name",
          "username",
          "email",
          "phoneNumber",
          "firstName",
          "lastName",
        ],
      },
      {
        model: db.projectUnitDetails,
        as: "projectUnit",
        required: true,
        where: { projectId },
        attributes: ["Id", "projectId", "unitId", "unitCode", "titleOrProjectName"],
      },
    ],
    order: [
      ["officerId", "ASC"],
      ["officerType", "ASC"],
      ["createdAt", "DESC"],
    ],
  });

  const grouped = assignments.reduce((acc, assignment) => {
    const assignmentData = assignment.get({ plain: true });
    const key = `${assignment.officerId}__${assignment.officerType}`;
    if (!acc.has(key)) {
      acc.set(key, {
        officerId: assignment.officerId,
        officerType: assignment.officerType,
        officer: assignmentData.officer || null,
        assignments: [],
      });
    }
    delete assignmentData.officer;
    acc.get(key).assignments.push(assignmentData);
    return acc;
  }, new Map());

  return Array.from(grouped.values());
};

const getProjectById = async (projectId) => {
  // Always include all relations when fetching single project
  const include = [
    ALLOWED_INCLUDES.projectMilestones,
    ALLOWED_INCLUDES.financialDetails,
    ALLOWED_INCLUDES.landDetails,
    ALLOWED_INCLUDES.contactDetails,
    ALLOWED_INCLUDES.tenderDetails,
    ALLOWED_INCLUDES.contractor,
    ALLOWED_INCLUDES.fundingPartners,
    ALLOWED_INCLUDES.unitDetails,
    ALLOWED_INCLUDES.sector,
    ALLOWED_INCLUDES.projectType,
    ALLOWED_INCLUDES.district,
    ALLOWED_INCLUDES.state,
    ALLOWED_INCLUDES.block,
  ];

  const result = await projects.findByPk(projectId, {
    include,
  });

  // Fetch attachments separately (polymorphic)
  if (result) {
    const projectAttachments = await db.attachments.findAll({
      where: { entityId: projectId, entityType: "Project" },
    });
    result.dataValues.attachments = projectAttachments;
  }

  return result;
};

module.exports = {
  getAllProjects,
  saveProjectSection,
  createProjectDocument,
  initProject,
  submitProject,
  approveOrRejectProject,
  sendForFinancialPlanning,
  saveFinancialPlanning,
  submitProjectBatch,
  getProjectList,
  getProjectListV2,
  getProjectDynamicFields,
  getIncompleteProjectsByStateId,
  getMilestoneList,
  assignProjectUnitOfficer,
  getProjectUnitsWithActiveOfficers,
  getProjectUnitAssignmentGroups,
  PROJECT_UNIT_OFFICER_TYPES,
  PROJECT_UNIT_ASSIGN_FILTERS,
  getProjectById
};
