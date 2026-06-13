const db = require("../models");
const projects = db.projects;
const { generateProjectUniqueId } = require("../utils/projectUniqueId");
const { genrateUUI } = require("../utils/generateUniqueId");
const redisService = require("../utils/redisService");

async function invalidateProjectCache(projectId) {
  try {
    if (projectId) {
      await redisService.del(`pms:project:detail:${projectId}`);
      await redisService.del(`pms:project:financial_info:${projectId}`);
      await redisService.del(`fms:project:${projectId}`);
      await redisService.delPattern(`fms:project_voucher:${projectId}`);
    }
    await redisService.delPattern("pms:project:list:*");
    await redisService.delPattern("pms:project:listv2:*");
    await redisService.delPattern("pms:project:incomplete:*");
    await redisService.delPattern("pms:project:all:*");
    await redisService.delPattern("fms:project:*");
    await redisService.delPattern("fms:project_voucher:*");
    await redisService.delPattern("pms:dashboard:*");
  } catch (err) {
    console.error("Failed to invalidate project cache:", err.message);
  }
}

async function getSimilarStateIds(stateId) {
  if (!stateId) return [];
  const state = await db.states.findByPk(stateId);
  if (!state) return [stateId];
  
  const originalName = state.name.toLowerCase().trim();
  const words = originalName.replace(/&/g, 'and').split(/[\s_-]+/).filter(w => w.length > 2 && w !== 'and' && w !== 'the' && w !== 'islands');
  
  if (words.length === 0) return [stateId];
  
  const allStates = await db.states.findAll({ attributes: ['Id', 'name'], raw: true });
  
  const matchedIds = allStates.filter(s => {
    const sName = s.name.toLowerCase();
    return words.some(word => sName.includes(word));
  }).map(s => s.Id);
  
  return matchedIds.length > 0 ? matchedIds : [stateId];
}

const userService = require("./userService");
const { Op } = db.Sequelize;

const decryptOfficerUserForResponse = async (officer) => {
  if (!officer) return null;

  const decrypted = { ...officer };

  decrypted.firstName = await userService.decryptFieldIfEncrypted(
    decrypted.firstName
  );
  decrypted.lastName = await userService.decryptFieldIfEncrypted(
    decrypted.lastName
  );
  decrypted.name = await userService.decryptFieldIfEncrypted(decrypted.name);
  decrypted.email = await userService.decryptFieldIfEncrypted(decrypted.email);
  decrypted.phoneNumber = await userService.decryptFieldIfEncrypted(
    decrypted.phoneNumber
  );
  decrypted.username = await userService.decryptFieldIfEncrypted(
    decrypted.username
  );
  decrypted.alternateEmailId = await userService.decryptFieldIfEncrypted(
    decrypted.alternateEmailId
  );
  decrypted.designation = await userService.decryptFieldIfEncrypted(
    decrypted.designation
  );

  if (decrypted.role) {
    decrypted.role = {
      ...decrypted.role,
      name: await userService.decryptFieldIfEncrypted(decrypted.role.name),
      label: await userService.decryptFieldIfEncrypted(decrypted.role.label),
      description: await userService.decryptFieldIfEncrypted(
        decrypted.role.description
      ),
    };
  }

  return decrypted;
};

const formatProjectAssignmentForResponse = async (row) => {
  const plain = row.get ? row.get({ plain: true }) : row;
  const user = plain.user || {};

  return {
    Id: plain.Id,
    userId: plain.userId,
    projectId: plain.projectId,
    status: plain.status,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    user: {
      Id: user.Id,
      username: await userService.decryptFieldIfEncrypted(user.username),
      email: await userService.decryptFieldIfEncrypted(user.email),
      phone: await userService.decryptFieldIfEncrypted(user.phoneNumber),
      firstName: await userService.decryptFieldIfEncrypted(user.firstName),
      lastName: await userService.decryptFieldIfEncrypted(user.lastName),
      roleName: await userService.decryptFieldIfEncrypted(user.role?.name),
    },
  };
};

const fetchAssignmentsByProjectIds = async (projectIds) => {
  const assignmentsByProjectId = new Map(
    projectIds.map((projectId) => [projectId, []])
  );

  if (projectIds.length === 0) {
    return assignmentsByProjectId;
  }

  const assignments = await db.userProjects.findAll({
    where: { projectId: { [Op.in]: projectIds } },
    include: [
      {
        model: db.users,
        attributes: [
          "Id",
          "username",
          "email",
          "phoneNumber",
          "firstName",
          "lastName",
        ],
        include: [{ model: db.roles, as: "role", attributes: ["name"] }],
      },
    ],
    order: [["createdAt", "DESC"]],
  });

  const mappedAssignments = await Promise.all(
    assignments.map(formatProjectAssignmentForResponse)
  );

  for (const assignment of mappedAssignments) {
    assignmentsByProjectId.get(assignment.projectId)?.push(assignment);
  }

  return assignmentsByProjectId;
};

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

const LIST_V2_SORT_KEYS = ["createdAt"];
const LIST_V2_SORT_ORDERS = ["ASC", "DESC"];

const buildProjectDisplayStatus = (
  currentLevelStatus,
  approvalPipeline,
  currentLevelIndex
) => {
  const status = currentLevelStatus ?? "";
  const levelIndex = Number.isInteger(currentLevelIndex) ? currentLevelIndex : 0;
  const levelRoles = Array.isArray(approvalPipeline?.[levelIndex])
    ? approvalPipeline[levelIndex].filter(Boolean)
    : [];

  if (!levelRoles.length) {
    return null;
  }

  return `${status} at ${levelRoles.join(", ")}`;
};

const projectDisplayStatusSql = (tableAlias = "projects") => {
  const table = tableAlias.startsWith('"') ? tableAlias : `"${tableAlias}"`;
  const pipelineLevel = `COALESCE(${table}."approvalPipeline"::jsonb -> COALESCE(${table}."currentLevelIndex", 0), '[]'::jsonb)`;
  const rolesAgg = `(
    SELECT string_agg(elem, ', ')
    FROM jsonb_array_elements_text(${pipelineLevel}) AS elem
  )`;

  return `CASE
    WHEN ${rolesAgg} IS NULL OR ${rolesAgg} = '' THEN NULL
    ELSE CONCAT(COALESCE(${table}."currentLevelStatus", ''), ' at ', ${rolesAgg})
  END`;
};

const resolveListV2ActorContext = async (actorId) => {
  const currentUser = await db.users.findByPk(actorId, {
    attributes: ["Id", "stateId", "districtId"],
    include: [{ model: db.roles, as: "role", attributes: ["Id", "name"] }],
  });

  if (!currentUser) {
    throw new Error("User not found");
  }

  const currentRoleName = currentUser.role?.name;
  const allowedCreatorRoleNames =
    ROLE_PROJECT_VISIBILITY[currentRoleName] || [currentRoleName];
  const additionalScopeChecks = ROLE_ADDITIONAL_SCOPE[currentRoleName] || [];

  const creatorRoles = await db.roles.findAll({
    attributes: ["Id"],
    where: {
      name: { [Op.in]: allowedCreatorRoleNames },
    },
  });

  return {
    currentUser,
    allowedCreatorRoleIds: creatorRoles.map((role) => role.Id),
    additionalScopeChecks,
  };
};

const applyListV2VisibilityFilters = async ({
  where,
  currentUser,
  allowedCreatorRoleIds,
  additionalScopeChecks,
  createdByRole,
}) => {
  if (createdByRole) {
    if (!ALLOWED_INIT_CREATOR_ROLES.includes(createdByRole)) {
      const error = new Error(
        `Invalid createdByRole. Allowed values: ${ALLOWED_INIT_CREATOR_ROLES.join(", ")}`
      );
      error.statusCode = 400;
      throw error;
    }

    const creatorRole = await db.roles.findOne({
      attributes: ["Id"],
      where: { name: createdByRole },
    });

    if (!creatorRole) {
      const error = new Error(`Role not found: ${createdByRole}`);
      error.statusCode = 400;
      throw error;
    }

    if (
      allowedCreatorRoleIds.length > 0 &&
      !allowedCreatorRoleIds.includes(creatorRole.Id)
    ) {
      const error = new Error(
        "You are not allowed to filter projects by this creator role"
      );
      error.statusCode = 403;
      throw error;
    }

    where.createdByRole = creatorRole.Id;
  } else if (allowedCreatorRoleIds.length > 0) {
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
};

const DISTRICT_SCOPED_PROJECT_ROLES = ["District Agency", "Implementing Agency"];
const STATE_SCOPED_PROJECT_ROLE = "State Agency";

const isScopedIdDifferent = (left, right) =>
  String(left ?? "") !== String(right ?? "");

const validateProjectOverviewGeoAccess = (actor, project, { districtId, stateId }) => {
  const roleName = actor?.role?.name;
  if (!roleName) return;

  const actorDistrictId = actor.districtId ?? null;
  const actorStateId = actor.stateId ?? null;

  if (DISTRICT_SCOPED_PROJECT_ROLES.includes(roleName)) {
    if (
      districtId !== undefined &&
      isScopedIdDifferent(districtId, actorDistrictId)
    ) {
      throw new Error("Invalid: districtId must match your assigned district");
    }
    if (
      stateId !== undefined &&
      isScopedIdDifferent(stateId, actorStateId)
    ) {
      throw new Error("Invalid: stateId must match your assigned state");
    }

    const creatorDistrictMismatch = isScopedIdDifferent(
      project.createdByDistrict,
      actorDistrictId
    );
    const creatorStateMismatch = isScopedIdDifferent(
      project.createdByState,
      actorStateId
    );
    if (creatorDistrictMismatch && creatorStateMismatch) {
      throw new Error(
        "Invalid: you are not allowed to update this project outside your district and state"
      );
    }
  }

  if (roleName === STATE_SCOPED_PROJECT_ROLE) {
    if (
      stateId !== undefined &&
      isScopedIdDifferent(stateId, actorStateId)
    ) {
      throw new Error("Invalid: stateId must match your assigned state");
    }
    if (isScopedIdDifferent(project.createdByState, actorStateId)) {
      throw new Error(
        "Invalid: you are not allowed to update this project outside your state"
      );
    }
  }
};

const ALLOWED_SUBMIT_ROLES = [
  "District Agency",
  "Implementing Agency",
  "Line Ministry",
  "Ministry Admin",
];
const ALLOWED_BATCH_SUBMIT_ROLES = ["CGO( Central Government Organization)", "State Agency"];
const ALLOWED_APPROVE_REJECT_ROLES = ["Line Ministry", "Ministry Admin"];
const ALLOWED_SAVE_FINANCIAL_PLANNING_ROLES = ["State", "CGO( Central Government Organization)"];
const PROJECT_LEVEL_STATUS = {
  DRAFT: "Draft",
  REVIEW_PENDING: "Review Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};
const APPROVE_REJECT_ACTIONS = [
  PROJECT_LEVEL_STATUS.APPROVED,
  PROJECT_LEVEL_STATUS.REJECTED,
];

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
const FIELD_OFFICER_ROLE_NAME = "Field Officer";
const DISTRICT_OFFICER_ROLE_NAME = "District Officer";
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
  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(limit) || 50));
  const cacheKey = `pms:project:all:${includeParam || "default"}:${pageNum}:${limitNum}`;
  const cached = await redisService.get(cacheKey);
  if (cached) return cached;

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

  const result = {
    data: rows,
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum),
    },
  };
  await redisService.set(cacheKey, result, 600);
  return result;
};

const getProjectList = async (
  search = "",
  page = 1,
  limit = 100,
  onlyIncludeEligibleAmtProjects = "false",
  stateName = null,
  stateId = null,
  billDate = null,
  amount = null,
  bypassCache = "false",
  fieldOfficerAssigned = null,
  includeProjectAssignments = "false"
) => {
  const shouldIncludeAssignments = includeProjectAssignments === "true";
  const cacheKey = `pms:project:list:${search}:${page}:${limit}:${onlyIncludeEligibleAmtProjects}:${stateName || ""}:${stateId || ""}:${billDate || ""}:${amount || ""}:${fieldOfficerAssigned ?? ""}:${includeProjectAssignments}`;
  let cached = null;
  if (bypassCache !== "true") {
    cached = await redisService.get(cacheKey);
  }
  if (cached) return cached;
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
    const similarStateIds = await getSimilarStateIds(stateId);
    where.stateId = { [db.Sequelize.Op.in]: similarStateIds };
  }

  // only show approved projects (upstream fix) - support NULL for local DB
  andConditions.push(
    db.sequelize.literal(
      `("projects"."refStatusId" = 1 OR "projects"."refStatusId" IS NULL)`
    )
  );

  if (fieldOfficerAssigned === "1" || fieldOfficerAssigned === 1) {
    andConditions.push(
      db.sequelize.literal(`
        EXISTS (
          SELECT 1
          FROM "userProjects" up
          INNER JOIN "users" u ON u."Id" = up."userId"
          INNER JOIN "roles" r ON r."Id" = u."roleId"
          WHERE up."projectId" = "projects"."Id"
            AND r."name" = '${FIELD_OFFICER_ROLE_NAME}'
        )
      `)
    );
  } else if (fieldOfficerAssigned === "0" || fieldOfficerAssigned === 0) {
    andConditions.push(
      db.sequelize.literal(`
        NOT EXISTS (
          SELECT 1
          FROM "userProjects" up
          INNER JOIN "users" u ON u."Id" = up."userId"
          INNER JOIN "roles" r ON r."Id" = u."roleId"
          WHERE up."projectId" = "projects"."Id"
            AND r."name" = '${FIELD_OFFICER_ROLE_NAME}'
        )
      `)
    );
  }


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
    logging: console.log
  });

  const assignmentsByProjectId = shouldIncludeAssignments
    ? await fetchAssignmentsByProjectIds(rows.map((project) => project.Id))
    : null;

  // Transform to flat structure for backward compatibility
  const data = rows.map((project) => {
    const centralShare = Number(project.financialDetails?.centralSupport || 0);
    const totalCentralUcReceived = Number(project.financialDetails?.totalCentralUcReceived || 0);
    const utilizationPercentage = centralShare > 0
      ? parseFloat(Math.min(100, (totalCentralUcReceived / centralShare) * 100).toFixed(2))
      : 0;

    const item = {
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

    if (shouldIncludeAssignments) {
      item.assignments = assignmentsByProjectId.get(project.Id) || [];
    }

    return item;
  });

  const result = {
    data,
    page: pageNum,
    limit: limitNum,
    total: count,
    totalPages: Math.ceil(count / limitNum),
  };
  await redisService.set(cacheKey, result, 600);
  return result;
};

const getProjectListV2 = async (
  actorId,
  search = "",
  page = 1,
  limit = 100,
  stateId = null,
  districtId = null,
  createdByRole = null,
  sortKey = "createdAt",
  sortOrder = "DESC",
  displayStatus = null
) => {
  console.log("stateId", stateId)
  const { currentUser, allowedCreatorRoleIds, additionalScopeChecks } = await resolveListV2ActorContext(actorId);

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 100);
  const offset = (pageNum - 1) * limitNum;
  const searchPattern = search ? `%${search.trim()}%` : null;

  const where = {};
  const andConditions = [];
  if (searchPattern) {
    where[db.Sequelize.Op.or] = [
      { projectName: { [db.Sequelize.Op.iLike]: searchPattern } },
      { projectUniqueId: { [db.Sequelize.Op.iLike]: searchPattern } },
    ];
  }
  if (stateId) {
    where.stateId = stateId;
  }
  if (districtId) {
    where.districtId = districtId;
  }
  if (districtId) {
    where.districtId = districtId;
  }

  // await applyListV2VisibilityFilters({
  //   where,
  //   currentUser,
  //   allowedCreatorRoleIds,
  //   additionalScopeChecks,
  //   createdByRole,
  // });

  if (displayStatus) {
    andConditions.push(
      db.sequelize.literal(
        `(${projectDisplayStatusSql()}) = ${db.sequelize.escape(displayStatus)}`
      )
    );
  }

  where[db.Sequelize.Op.and] = andConditions;

  const resolvedSortKey = sortKey || "createdAt";
  const resolvedSortOrder = (sortOrder || "DESC").toUpperCase();

  if (!LIST_V2_SORT_KEYS.includes(resolvedSortKey)) {
    const error = new Error(
      `Invalid sortKey. Allowed values: ${LIST_V2_SORT_KEYS.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }
  if (!LIST_V2_SORT_ORDERS.includes(resolvedSortOrder)) {
    const error = new Error(
      `Invalid sortOrder. Allowed values: ${LIST_V2_SORT_ORDERS.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }

  const { count, rows } = await projects.findAndCountAll({
    attributes: [
      "Id",
      "projectUniqueId",
      "projectName",
      [db.sequelize.literal(`(${projectDisplayStatusSql()})`), "displayStatus"],
      "currentLevelStatus",
      "approvalPipeline",
      "currentLevelIndex",
      "lastRemark",
      "createdByRole",
      "createdByDistrict",
      "createdByState",
      "createdAt"
    ],
    where,
    include: [
      {
        model: db.projectApprovalLogs,
        as: "approvalLogs",
        attributes: [
          "Id",
          "action",
          "levelIndex",
          "previousStatus",
          "newStatus",
          "remarks",
          "actorId",
          "actorRoleId",
          "batchId",
          "createdAt",
        ],
        include: [
          {
            model: db.roles,
            as: "actorRole",
            attributes: ["name"],
          },
        ],
        order: [["createdAt", "DESC"]],
        separate: true,
      },
      {
        model: db.districts,
        as: "district",
        attributes: ["name"]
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
      },
      {
        model: db.states,
        as: "state",
        attributes: ["name"],
      }
    ],
    order: [[resolvedSortKey, resolvedSortOrder]],
    limit: limitNum,
    offset,
    distinct: true,
  });

  const data = rows.map((project) => ({
    Id: project.Id,
    projectName: project?.projectName || null,
    stateName: project?.state?.name || null,
    districtName: project.district?.name || null,
    yearOfApproval: project?.approvalFinancialYear?.value || null,
    projectUniqueId: project.projectUniqueId || null,
    displayStatus: project?.displayStatus || null,
    createdAt: project?.createdAt || null,
    createdByRole: project?.createdByRole || null,
    createdByDistrict: project?.createdByDistrict || null,
    createdByState: project?.createdByState || null,
    approvalPipeline: project?.approvalPipeline || null,
    currentLevelIndex: project?.currentLevelIndex || null,
    currentLevelStatus: project?.currentLevelStatus || null,
    lastRemark: project?.lastRemark || null,
    approvalLogs: project?.approvalLogs || null,
  }));

  return {
    data,
    page: pageNum,
    limit: limitNum,
    total: count,
    totalPages: Math.ceil(count / limitNum),
  };
};


const getProjectDisplayStatusValues = async () => {
  const whereClauses = [
    `(${projectDisplayStatusSql("p")}) IS NOT NULL`,
  ];
  const rows = await db.sequelize.query(
    `SELECT DISTINCT (${projectDisplayStatusSql("p")}) AS "displayStatus"
     FROM "projects" p
     WHERE ${whereClauses.join(" AND ")}
     ORDER BY "displayStatus" ASC`,
    {
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
  return rows.map((row) => row.displayStatus).filter(Boolean);
};

const getIncompleteProjectsByStateId = async (stateId) => {
  const cacheKey = `pms:project:incomplete:${stateId || "all"}`;
  const cached = await redisService.get(cacheKey);
  if (cached) return cached;
  const where = {
    status: {
      [db.Sequelize.Op.notIn]: ['Complete', 'Completed']
    }
  };

  if (stateId) {
    const similarStateIds = await getSimilarStateIds(stateId);
    where.stateId = { [db.Sequelize.Op.in]: similarStateIds };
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
  const result = rows.map((project) => ({
    Id: project.Id,
    projectName: project.getDataValue("projectName"),
    stateName: project.district?.state?.name || null,
    districtName: project.district?.name || null,
    yearOfApproval: project.approvalFinancialYear?.value || null,
    blockName: project.getDataValue("blockName"),
    projectUniqueId: project.projectUniqueId,
  }));
  await redisService.set(cacheKey, result, 600);
  return result;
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
    const similarStateIds = await getSimilarStateIds(stateId);
    projectWhere.stateId = { [db.Sequelize.Op.in]: similarStateIds };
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

const isMissingRequiredValue = (value) => {
  if (value === null || value === undefined) return true;
  if (typeof value === "string" && value.trim() === "") return true;
  return false;
};

const PROJECT_FIELD_LABELS = {
  projectName: "Project name",
  districtId: "District",
  stateId: "State",
  sectorId: "Sector",
  projectTypeId: "Project type",
  infrastructureType: "Infrastructure type",
  nUnits: "Number of units",
  beneficiaryDetail: "Beneficiary details",
  likelyNumberOfBeneficaries: "Likely number of beneficiaries",
  likelyNumberOfEmployeementGenerated: "Likely employment generated",
  projectUniqueId: "Project unique ID",
  projectStartDate: "Project start date",
  projectEndDate: "Project end date",
  titleOrProjectName: "Unit title",
  areaTypeId: "Area type",
  blockId: "Block",
  address: "Address",
  unitCost: "Unit cost",
  totalProjectCost: "Total project cost",
  baseFinancialYearId: "Base financial year",
  centralSupport: "Central support",
  stateSupport: "State support",
  isLandAvailable: "Land availability",
  isLandInPossession: "Land in possession",
  landOwnedBy: "Land owned by",
  landArea: "Land area",
  landAreaUnitId: "Land area unit",
  landRemAcqPercent: "Remaining land acquisition (%)",
  likelyDatePendingLandAcq: "Expected date for pending land acquisition",
  isFreeFromEncumrance: "Free from encumbrance",
  isDisputedLand: "Disputed land status",
  milestoneName: "Milestone name",
  milestoneDescription: "Milestone description",
  milestoneStartDate: "Milestone start date",
  milestoneTargetDate: "Milestone target date",
  cost: "Milestone cost",
  contactPersonName: "Contact person name",
  contactPhone: "Contact phone",
  contactPersonEmail: "Contact email",
  contactPersonDesignation: "Contact person designation",
};

const getFieldLabel = (field) => PROJECT_FIELD_LABELS[field] || field;

const collectMissingFieldMessages = (
  source,
  fields,
  { booleanFields = [] } = {}
) => {
  if (!source) return [];

  const messages = [];
  for (const field of fields) {
    const value = source[field];
    if (booleanFields.includes(field)) {
      if (value === null || value === undefined) {
        messages.push(`${getFieldLabel(field)} is required`);
      }
      continue;
    }
    if (isMissingRequiredValue(value)) {
      messages.push(`${getFieldLabel(field)} is required`);
    }
  }
  return messages;
};

const pushValidationSection = (sections, section, errors) => {
  if (errors.length > 0) {
    sections.push({ section, errors });
  }
};

const buildProjectValidationFailure = (projectId, project, sections) => ({
  projectId,
  projectName: project?.projectName?.trim() || null,
  projectUniqueId: project?.projectUniqueId || null,
  sections,
});

const PROJECT_FILLED_SCALAR_FIELDS = [
  "projectName",
  "districtId",
  "stateId",
  "sectorId",
  "projectTypeId",
  "infrastructureType",
  "nUnits",
  "beneficiaryDetail",
  "likelyNumberOfBeneficaries",
  "likelyNumberOfEmployeementGenerated",
  "projectUniqueId",
];

const PROJECT_FILLED_UNIT_FIELDS = [
  "titleOrProjectName",
  "areaTypeId",
  "blockId",
  "address",
  "unitCost",
];

const PROJECT_FILLED_FINANCIAL_FIELDS = [
  "totalProjectCost",
  "baseFinancialYearId",
  "centralSupport",
  "stateSupport",
];

const PROJECT_FILLED_LAND_FIELDS = [
  "isLandAvailable",
  "isLandInPossession",
  "landOwnedBy",
  "landArea",
  "landAreaUnitId",
  "landRemAcqPercent",
  "likelyDatePendingLandAcq",
  "isFreeFromEncumrance",
  "isDisputedLand",
];

const PROJECT_FILLED_DATE_FIELDS = ["projectStartDate", "projectEndDate"];

const PROJECT_FILLED_MILESTONE_FIELDS = [
  "milestoneName",
  "milestoneDescription",
  "milestoneStartDate",
  "milestoneTargetDate",
  "cost",
];

const PROJECT_FILLED_CONTACT_FIELDS = [
  "contactPersonName",
  "contactPhone",
  "contactPersonEmail",
  "contactPersonDesignation",
];

const checkProjectsFilled = async (projectIds) => {
  if (!Array.isArray(projectIds) || projectIds.length === 0) {
    return [
      buildProjectValidationFailure(null, null, [
        {
          section: "Request",
          errors: ["At least one project must be provided"],
        },
      ]),
    ];
  }

  const uniqueProjectIds = [...new Set(projectIds.filter(Boolean))];
  const rows = await projects.findAll({
    where: { Id: { [Op.in]: uniqueProjectIds } },
    include: [
      { model: db.projectUnitDetails, as: "unitDetails", required: false },
      { model: db.projectFinancialDetails, as: "financialDetails", required: false },
      { model: db.projectLandDetails, as: "landDetails", required: false },
      { model: db.projectMilestones, as: "projectMilestones", required: false },
      { model: db.projectContactDetails, as: "contactDetails", required: false },
    ],
  });

  const projectById = new Map(rows.map((row) => [row.Id, row]));
  const failures = [];

  for (const projectId of uniqueProjectIds) {
    const sections = [];
    const project = projectById.get(projectId);

    if (!project) {
      failures.push(
        buildProjectValidationFailure(projectId, null, [
          {
            section: "Project",
            errors: ["This project could not be found"],
          },
        ])
      );
      continue;
    }

    pushValidationSection(
      sections,
      "Project overview",
      collectMissingFieldMessages(project, PROJECT_FILLED_SCALAR_FIELDS)
    );

    const units = project.unitDetails || [];
    if (!units.length) {
      pushValidationSection(sections, "Units", [
        "At least one unit must be added in Project overview",
      ]);
    } else {
      units.forEach((unit, index) => {
        const unitLabel =
          unit.titleOrProjectName?.trim() || `Unit ${index + 1}`;
        pushValidationSection(
          sections,
          unitLabel,
          collectMissingFieldMessages(unit, PROJECT_FILLED_UNIT_FIELDS)
        );
      });
    }

    if (!project.financialDetails) {
      pushValidationSection(sections, "Financial details", [
        "Financial details section has not been saved yet",
      ]);
    } else {
      pushValidationSection(
        sections,
        "Financial details",
        collectMissingFieldMessages(
          project.financialDetails,
          PROJECT_FILLED_FINANCIAL_FIELDS
        )
      );
    }

    if (!project.landDetails) {
      pushValidationSection(sections, "Land details", [
        "Land details section has not been saved yet",
      ]);
    } else {
      pushValidationSection(
        sections,
        "Land details",
        collectMissingFieldMessages(project.landDetails, PROJECT_FILLED_LAND_FIELDS, {
          booleanFields: [
            "isLandAvailable",
            "isLandInPossession",
            "isFreeFromEncumrance",
            "isDisputedLand",
          ],
        })
      );
    }

    pushValidationSection(
      sections,
      "Project schedule",
      collectMissingFieldMessages(project, PROJECT_FILLED_DATE_FIELDS)
    );

    const milestones = project.projectMilestones || [];
    if (!milestones.length) {
      pushValidationSection(sections, "Milestones", [
        "At least one milestone must be added",
      ]);
    } else {
      milestones.forEach((milestone, index) => {
        const milestoneLabel =
          milestone.milestoneName?.trim() || `Milestone ${index + 1}`;
        pushValidationSection(
          sections,
          milestoneLabel,
          collectMissingFieldMessages(milestone, PROJECT_FILLED_MILESTONE_FIELDS)
        );
      });
    }

    if (!project.contactDetails) {
      pushValidationSection(sections, "Contact details", [
        "Contact details section has not been saved yet",
      ]);
    } else {
      pushValidationSection(
        sections,
        "Contact details",
        collectMissingFieldMessages(
          project.contactDetails,
          PROJECT_FILLED_CONTACT_FIELDS
        )
      );
    }

    if (sections.length > 0) {
      failures.push(buildProjectValidationFailure(projectId, project, sections));
    }
  }

  return failures.length === 0 ? true : failures;
};

const assertProjectsFilled = async (projectIds) => {
  const result = await checkProjectsFilled(projectIds);
  if (result !== true) {
    const error = new Error(
      result.length === 1
        ? `Please complete all required details for "${result[0].projectName || result[0].projectUniqueId || result[0].projectId}" before proceeding.`
        : `Please complete all required details for ${result.length} projects before proceeding.`
    );
    error.statusCode = 400;
    error.validationErrors = result;
    throw error;
  }
};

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

const propagateProjectAssignmentsToUnit = async (projectId, unitId, transaction) => {
  // Find all assignments for this project in userProjects
  const assignments = await db.userProjects.findAll({
    where: { projectId },
    include: [
      {
        model: db.users,
        attributes: ["Id"],
        include: [{ model: db.roles, as: "role", attributes: ["name"] }],
      },
    ],
    transaction,
  });

  const payloads = [];

  for (const assignment of assignments) {
    const roleName = assignment.user?.role?.name;
    const isTargetOfficer = roleName === FIELD_OFFICER_ROLE_NAME || roleName === DISTRICT_OFFICER_ROLE_NAME;

    if (isTargetOfficer) {
      payloads.push({
        projectId: unitId, // Storing unit ID in projectId
        userId: assignment.userId,
        status: "ASSIGNED",
        remarks: assignment.remarks ?? null,
      });
    }
  }

  if (payloads.length > 0) {
    // Check if assignments already exist for the unit to avoid duplicates
    const existingUnitAssignments = await db.userProjects.findAll({
      where: {
        projectId: unitId,
        userId: { [Op.in]: payloads.map((p) => p.userId) },
      },
      transaction,
    });

    const existingUserIds = new Set(existingUnitAssignments.map((a) => a.userId));
    const payloadsToCreate = payloads.filter((p) => !existingUserIds.has(p.userId));

    if (payloadsToCreate.length > 0) {
      await db.userProjects.bulkCreate(payloadsToCreate, { transaction });
    }
  }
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
      const createdUnit = await Model.create(
        { ...data, projectId, createdBy: actorId, updatedBy: actorId },
        { transaction }
      );
      if (Model.name === "projectUnitDetails") {
        await propagateProjectAssignmentsToUnit(projectId, createdUnit.Id, transaction);
      }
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

  const actor = await db.users.findByPk(actorId, {
    attributes: ["Id", "stateId", "districtId"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
    transaction,
  });

  validateProjectOverviewGeoAccess(actor, project, {
    districtId: projectFields.districtId,
    stateId: projectFields.stateId,
  });

  const projectUpdate = pickDefined({
    projectName: projectFields.projectName,
    stateId: projectFields.stateId,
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
    await invalidateProjectCache(projectId);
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
    await invalidateProjectCache(projectId);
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
        currentLevelStatus: PROJECT_LEVEL_STATUS.DRAFT,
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
    await invalidateProjectCache(project.Id);
    return { Id: project.Id };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const submitProject = async (projectId, actorId, remarks) => {
  await assertProjectsFilled([projectId]);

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
        currentLevelStatus: PROJECT_LEVEL_STATUS.REVIEW_PENDING,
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
      newStatus: PROJECT_LEVEL_STATUS.REVIEW_PENDING,
      remarks,
      actorId,
      actorRoleId: user.roleId ?? user.role?.Id ?? null,
      transaction,
    });

    await transaction.commit();

    return {
      Id: projectId,
      currentLevelIndex: nextLevelIndex,
      currentLevelStatus: PROJECT_LEVEL_STATUS.REVIEW_PENDING,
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
    const error = new Error(
      `action must be "${PROJECT_LEVEL_STATUS.APPROVED}" or "${PROJECT_LEVEL_STATUS.REJECTED}"`
    );
    error.statusCode = 400;
    throw error;
  }

  if (!transaction) {
    await assertProjectsFilled([projectId]);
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
  await assertProjectsFilled([projectId]);

  const transaction = await db.sequelize.transaction();

  try {
    const approveResult = await approveOrRejectProject(
      projectId,
      { action: PROJECT_LEVEL_STATUS.APPROVED, remarks },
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

  await assertProjectsFilled(projectIds);

  const transaction = await db.sequelize.transaction();

  try {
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
        currentLevelStatus: PROJECT_LEVEL_STATUS.REVIEW_PENDING,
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
          newStatus: PROJECT_LEVEL_STATUS.REVIEW_PENDING,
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

    // Deactivate/delete existing assignments of the same officer role/type for these units in userProjects
    const existingAssignments = await db.userProjects.findAll({
      where: {
        projectId: { [Op.in]: unitIds },
      },
      include: [
        {
          model: db.users,
          attributes: ["Id"],
          include: [{ model: db.roles, as: "role", attributes: ["name"] }],
        },
      ],
      transaction,
    });

    const targetRoleName = officerType === "FIELD_OFFICER" ? FIELD_OFFICER_ROLE_NAME : DISTRICT_OFFICER_ROLE_NAME;

    const assignmentIdsToDelete = existingAssignments
      .filter((row) => row.user?.role?.name === targetRoleName)
      .map((row) => row.Id);

    if (assignmentIdsToDelete.length > 0) {
      await db.userProjects.destroy({
        where: { Id: { [Op.in]: assignmentIdsToDelete } },
        transaction,
      });
    }

    const payload = unitIds.map((projectUnitDetailId) => ({
      projectId: projectUnitDetailId,
      userId: officerId,
      status: "ASSIGNED",
      remarks,
    }));

    const assignments = await db.userProjects.bulkCreate(payload, {
      transaction,
      returning: true,
    });

    await transaction.commit();
    await invalidateProjectCache();
    return assignments;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

// const assignFieldOfficer = async ({ projectIds, userId, remarks, actorId = null }) => {
//   const ids = Array.isArray(projectIds)
//     ? [...new Set(projectIds.filter(Boolean))]
//     : [];

//   if (ids.length === 0) {
//     const error = new Error("projectIds must be a non-empty array");
//     error.statusCode = 400;
//     throw error;
//   }

//   if (!userId) {
//     const error = new Error("userId is required");
//     error.statusCode = 400;
//     throw error;
//   }

//   const transaction = await db.sequelize.transaction();

//   try {
//     const user = await db.users.findByPk(userId, {
//       attributes: ["Id"],
//       include: [{ model: db.roles, as: "role", attributes: ["name"] }],
//       transaction,
//     });

//     if (!user) {
//       const error = new Error("User not found");
//       error.statusCode = 404;
//       throw error;
//     }

//     if (user.role?.name !== FIELD_OFFICER_ROLE_NAME) {
//       const error = new Error("User must have the Field Officer role");
//       error.statusCode = 400;
//       throw error;
//     }

//     const foundProjects = await projects.findAll({
//       where: { Id: { [Op.in]: ids } },
//       attributes: ["Id"],
//       transaction,
//     });

//     if (foundProjects.length !== ids.length) {
//       const foundIds = new Set(foundProjects.map((project) => project.Id));
//       const missingIds = ids.filter((id) => !foundIds.has(id));
//       const error = new Error(
//         `Project not found for Id(s): ${missingIds.join(", ")}`
//       );
//       error.statusCode = 404;
//       throw error;
//     }

//     // Check if any of the projects already has a Field Officer assigned
//     const existingFieldOfficerAssignments = await db.userProjects.findAll({
//       where: {
//         projectId: { [Op.in]: ids },
//       },
//       include: [
//         {
//           model: db.users,
//           attributes: ["Id"],
//           include: [
//             { model: db.roles, as: "role", attributes: ["name"] },
//           ],
//         },
//       ],
//       transaction,
//     });

//     const projectIdsWithFieldOfficer = [
//       ...new Set(
//         existingFieldOfficerAssignments
//           .filter((row) => row.user?.role?.name === FIELD_OFFICER_ROLE_NAME)
//           .map((row) => row.projectId)
//       ),
//     ];

//     if (projectIdsWithFieldOfficer.length > 0) {
//       const error = new Error(
//         `Field Officer is already assigned for projectId(s): ${projectIdsWithFieldOfficer.join(
//           ", "
//         )}`
//       );
//       error.statusCode = 400;
//       throw error;
//     }

//     const existingAssignmentsForUser = await db.userProjects.findAll({
//       where: {
//         userId,
//         projectId: { [Op.in]: ids },
//       },
//       attributes: ["projectId"],
//       transaction,
//     });
//     const existingProjectIdsForUser = new Set(
//       existingAssignmentsForUser.map((row) => row.projectId)
//     );

//     const projectIdsToCreate = ids.filter(
//       (id) => !existingProjectIdsForUser.has(id)
//     );
//     let created = [];

//     if (projectIdsToCreate.length > 0) {
//       created = await db.userProjects.bulkCreate(
//         projectIdsToCreate.map((projectId) => ({
//           userId,
//           projectId,
//           status: "ASSIGNED",
//           remarks: remarks ?? null,
//         })),
//         { transaction, returning: true }
//       );
//     }

//     // Assign to all project units
//     const projectUnits = await db.projectUnitDetails.findAll({
//       where: {
//         projectId: { [Op.in]: ids },
//         isDeleted: { [Op.ne]: 1 },
//       },
//       attributes: ["Id"],
//       transaction,
//     });

//     const unitIds = projectUnits.map((unit) => unit.Id);

//     if (unitIds.length > 0) {
//       // Find all existing assignments of Field Officers for these units
//       const existingAssignments = await db.userProjects.findAll({
//         where: {
//           projectId: { [Op.in]: unitIds },
//         },
//         include: [
//           {
//             model: db.users,
//             attributes: ["Id"],
//             include: [{ model: db.roles, as: "role", attributes: ["name"] }],
//           },
//         ],
//         transaction,
//       });

//       const assignmentIdsToDelete = existingAssignments
//         .filter((row) => row.user?.role?.name === FIELD_OFFICER_ROLE_NAME)
//         .map((row) => row.Id);

//       if (assignmentIdsToDelete.length > 0) {
//         await db.userProjects.destroy({
//           where: { Id: { [Op.in]: assignmentIdsToDelete } },
//           transaction,
//         });
//       }

//       // Create new unit assignments
//       const unitOfficerPayload = unitIds.map((projectUnitId) => ({
//         projectId: projectUnitId,
//         userId,
//         status: "ASSIGNED",
//         remarks: remarks ?? null,
//       }));

//       await db.userProjects.bulkCreate(unitOfficerPayload, { transaction });
//     }

//     await transaction.commit();
//     await Promise.all(ids.map((id) => invalidateProjectCache(id)));

//     return {
//       userId,
//       createdCount: created.length,
//       skippedCount: ids.length - created.length,
//       assignments: created,
//     };
//   } catch (error) {
//     await transaction.rollback();
//     throw error;
//   }
// };

const assignFieldOfficer = async ({ projectIds, userId, remarks, actorId = null }) => {
  const ids = Array.isArray(projectIds)
    ? [...new Set(projectIds.filter(Boolean))]
    : [];

  if (ids.length === 0) {
    const error = new Error("projectIds must be a non-empty array");
    error.statusCode = 400;
    throw error;
  }

  if (!userId) {
    const error = new Error("userId is required");
    error.statusCode = 400;
    throw error;
  }

  const transaction = await db.sequelize.transaction();
  let created = [];
let result = {};  
  try {
    const user = await db.users.findByPk(userId, {
      attributes: ["Id"],
      include: [{ model: db.roles, as: "role", attributes: ["name"] }],
      transaction,
    });

    if (!user) {
      const error = new Error("User not found");
      error.statusCode = 404;
      throw error;
    }

    if (user.role?.name !== FIELD_OFFICER_ROLE_NAME) {
      const error = new Error("User must have the Field Officer role");
      error.statusCode = 400;
      throw error;
    }

    const foundProjects = await projects.findAll({
      where: { Id: { [Op.in]: ids } },
      attributes: ["Id"],
      transaction,
    });

    if (foundProjects.length !== ids.length) {
      const foundIds = new Set(foundProjects.map((project) => project.Id));
      const missingIds = ids.filter((id) => !foundIds.has(id));
      const error = new Error(
        `Project not found for Id(s): ${missingIds.join(", ")}`
      );
      error.statusCode = 404;
      throw error;
    }

    // Check if any of the projects already has a Field Officer assigned
    const existingFieldOfficerAssignments = await db.userProjects.findAll({
      where: {
        projectId: { [Op.in]: ids },
      },
      include: [
        {
          model: db.users,
          attributes: ["Id"],
          include: [
            { model: db.roles, as: "role", attributes: ["name"] },
          ],
        },
      ],
      transaction,
    });

    const projectIdsWithFieldOfficer = [
      ...new Set(
        existingFieldOfficerAssignments
          .filter((row) => row.user?.role?.name === FIELD_OFFICER_ROLE_NAME)
          .map((row) => row.projectId)
      ),
    ];

    if (projectIdsWithFieldOfficer.length > 0) {
      const error = new Error(
        `Field Officer is already assigned for projectId(s): ${projectIdsWithFieldOfficer.join(", ")}`
      );
      error.statusCode = 400;
      throw error;
    }

    // Fetch project units only
    const projectUnits = await db.projectUnitDetails.findAll({
      where: {
        projectId: { [Op.in]: ids },
        isDeleted: { [Op.ne]: 1 },
      },
      attributes: ["Id"],
      transaction,
    });

    const unitIds = projectUnits.map((unit) => unit.Id);

    if (unitIds.length > 0) {
      // Find and delete existing Field Officer assignments for these units
      const existingUnitAssignments = await db.userProjects.findAll({
        where: {
          projectId: { [Op.in]: unitIds },
        },
        include: [
          {
            model: db.users,
            attributes: ["Id"],
            include: [{ model: db.roles, as: "role", attributes: ["name"] }],
          },
        ],
        transaction,
      });

      const assignmentIdsToDelete = existingUnitAssignments
        .filter((row) => row.user?.role?.name === FIELD_OFFICER_ROLE_NAME)
        .map((row) => row.Id);

      if (assignmentIdsToDelete.length > 0) {
        await db.userProjects.destroy({
          where: { Id: { [Op.in]: assignmentIdsToDelete } },
          transaction,
        });
      }

      // Create unit assignments only (no parent project row)
      created = await db.userProjects.bulkCreate(
        unitIds.map((projectUnitId) => ({
          projectId: projectUnitId,
          userId,
          status: "ASSIGNED",
          remarks: remarks ?? null,
        })),
        { transaction, returning: true }
      );
    }

    const result = {
      userId,
      createdCount: ids.length,
      skippedCount: 0,
      assignments: foundProjects.map((project, index) => ({
        Id: created[index]?.Id,
        userId,
        projectId: project.Id,
        status: "ASSIGNED",
        remarks: remarks ?? null,
        createdAt: created[index]?.createdAt,
        updatedAt: created[index]?.updatedAt,
      })),
    };

    await transaction.commit();
  } catch (error) {
    if (!transaction.finished) {
      await transaction.rollback();
    }
    throw error;
  }

  // Outside try-catch so cache failure doesn't trigger rollback
  await Promise.all(ids.map((id) => invalidateProjectCache(id)));

  return result;
};

const editFieldOfficer = async ({ projectId, userId, remarks, actorId = null }) => {
  if (!projectId) {
    const error = new Error("projectId is required");
    error.statusCode = 400;
    throw error;
  }

  if (!userId) {
    const error = new Error("userId is required");
    error.statusCode = 400;
    throw error;
  }

  const transaction = await db.sequelize.transaction();

  try {
    const user = await db.users.findByPk(userId, {
      attributes: ["Id"],
      include: [{ model: db.roles, as: "role", attributes: ["name"] }],
      transaction,
    });

    if (!user) {
      const error = new Error("User not found");
      error.statusCode = 404;
      throw error;
    }

    if (user.role?.name !== FIELD_OFFICER_ROLE_NAME) {
      const error = new Error("User must have the Field Officer role");
      error.statusCode = 400;
      throw error;
    }

    const project = await projects.findByPk(projectId, {
      attributes: ["Id"],
      transaction,
    });

    if (!project) {
      const error = new Error("Project not found");
      error.statusCode = 404;
      throw error;
    }

    const existingAssignments = await db.userProjects.findAll({
      where: { projectId },
      include: [
        {
          model: db.users,
          attributes: ["Id"],
          include: [{ model: db.roles, as: "role", attributes: ["name"] }],
        },
      ],
      transaction,
    });

    const existingFieldOfficerAssignment = existingAssignments.find(
      (row) => row.user?.role?.name === FIELD_OFFICER_ROLE_NAME
    );

    if (!existingFieldOfficerAssignment) {
      const error = new Error("Field officer is not assigned to this project");
      error.statusCode = 400;
      throw error;
    }

    await db.userProjects.destroy({
      where: { Id: existingFieldOfficerAssignment.Id },
      transaction,
    });

    const assignment = await db.userProjects.create(
      {
        userId,
        projectId,
        status: "ASSIGNED",
        remarks: remarks ?? null,
      },
      { transaction }
    );

    // Update all project units
    const projectUnits = await db.projectUnitDetails.findAll({
      where: {
        projectId,
        isDeleted: { [Op.ne]: 1 },
      },
      attributes: ["Id"],
      transaction,
    });

    const unitIds = projectUnits.map((unit) => unit.Id);

    if (unitIds.length > 0) {
      const existingAssignments = await db.userProjects.findAll({
        where: {
          projectId: { [Op.in]: unitIds },
        },
        include: [
          {
            model: db.users,
            attributes: ["Id"],
            include: [{ model: db.roles, as: "role", attributes: ["name"] }],
          },
        ],
        transaction,
      });

      const assignmentIdsToDelete = existingAssignments
        .filter((row) => row.user?.role?.name === FIELD_OFFICER_ROLE_NAME)
        .map((row) => row.Id);

      if (assignmentIdsToDelete.length > 0) {
        await db.userProjects.destroy({
          where: { Id: { [Op.in]: assignmentIdsToDelete } },
          transaction,
        });
      }

      const unitOfficerPayload = unitIds.map((projectUnitId) => ({
        projectId: projectUnitId,
        userId,
        status: "ASSIGNED",
        remarks: remarks ?? null,
      }));

      await db.userProjects.bulkCreate(unitOfficerPayload, { transaction });
    }

    await transaction.commit();
    await invalidateProjectCache(projectId);

    return {
      projectId,
      userId,
      previousUserId: existingFieldOfficerAssignment.userId,
      assignment,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const getProjectAssignments = async (projectIds) => {
  const ids = Array.isArray(projectIds)
    ? [...new Set(projectIds.filter(Boolean))]
    : [];

  if (ids.length === 0) {
    const error = new Error("projectIds must be a non-empty array");
    error.statusCode = 400;
    throw error;
  }

  const foundProjects = await projects.findAll({
    where: { Id: { [Op.in]: ids } },
    attributes: ["Id"],
  });

  if (foundProjects.length !== ids.length) {
    const foundIds = new Set(foundProjects.map((project) => project.Id));
    const missingIds = ids.filter((id) => !foundIds.has(id));
    const error = new Error(
      `Project not found for Id(s): ${missingIds.join(", ")}`
    );
    error.statusCode = 404;
    throw error;
  }

  const assignments = await db.userProjects.findAll({
    where: { projectId: { [Op.in]: ids } },
    include: [
      {
        model: db.users,
        attributes: ["Id", "email", "phoneNumber", "username"],
        include: [{ model: db.roles, as: "role", attributes: ["name"] }],
      },
    ],
    order: [
      ["projectId", "ASC"],
      ["createdAt", "DESC"],
    ],
  });

  const mappedAssignments = await Promise.all(
    assignments.map(async (row) => {
      const plain = row.get ? row.get({ plain: true }) : row;
      const user = plain.user || {};

      return {
        Id: plain.Id,
        userId: plain.userId,
        projectId: plain.projectId,
        status: plain.status,
        remarks: plain.remarks,
        createdAt: plain.createdAt,
        updatedAt: plain.updatedAt,
        user: {
          Id: user.Id,
          email: await userService.decryptFieldIfEncrypted(user.email),
          phone: await userService.decryptFieldIfEncrypted(user.phoneNumber),
          username: await userService.decryptFieldIfEncrypted(user.username),
          address: null,
          roleName: await userService.decryptFieldIfEncrypted(user.role?.name),
        },
      };
    })
  );

  const assignmentsByProjectId = new Map(ids.map((id) => [id, []]));
  for (const assignment of mappedAssignments) {
    assignmentsByProjectId.get(assignment.projectId).push(assignment);
  }

  return ids.map((projectId) => ({
    projectId,
    assignments: assignmentsByProjectId.get(projectId),
  }));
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
    FROM "userProjects" up_da
    JOIN "users" u_da ON up_da."userId" = u_da."Id"
    JOIN "roles" r_da ON u_da."roleId" = r_da."Id"
    WHERE up_da."projectId" = "projectUnitDetails"."Id"
      AND r_da."name" = '${DISTRICT_OFFICER_ROLE_NAME}'
  )`;
  const fieldAssignedExists = `EXISTS (
    SELECT 1
    FROM "userProjects" up_fa
    JOIN "users" u_fa ON up_fa."userId" = u_fa."Id"
    JOIN "roles" r_fa ON u_fa."roleId" = r_fa."Id"
    WHERE up_fa."projectId" = "projectUnitDetails"."Id"
      AND r_fa."name" = '${FIELD_OFFICER_ROLE_NAME}'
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
        model: db.userProjects,
        as: "userProjects",
        required: false,
        include: [
          {
            model: db.users,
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
    ],
    limit: limitNum,
    offset,
    distinct: true,
  });

  const data = await Promise.all(
    rows.map(async (row) => {
      const unit = row.get({ plain: true });
      unit.officers = [];

      if (Array.isArray(unit.userProjects) && unit.userProjects.length > 0) {
        for (const up of unit.userProjects) {
          if (up.user) {
            const roleName = up.user.role?.name;
            let officerType = null;
            if (roleName === FIELD_OFFICER_ROLE_NAME) {
              officerType = "FIELD_OFFICER";
            } else if (roleName === DISTRICT_OFFICER_ROLE_NAME) {
              officerType = "DISTRICT_OFFICER";
            }

            if (officerType) {
              const decryptedOfficer = await decryptOfficerUserForResponse(up.user);
              unit.officers.push({
                Id: up.Id,
                projectUnitId: up.projectId,
                officerId: up.userId,
                officerType,
                remarks: up.remarks || null,
                isActive: true,
                createdAt: up.createdAt,
                updatedAt: up.updatedAt,
                officer: decryptedOfficer,
              });
            }
          }
        }
      }
      delete unit.userProjects;

      return unit;
    })
  );

  return {
    data,
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum),
    },
  };
};

const getProjectUnitAssignmentGroups = async (projectId) => {
  const projectUnits = await db.projectUnitDetails.findAll({
    where: { projectId },
    attributes: ["Id", "unitId", "unitCode", "titleOrProjectName"],
  });

  const unitIds = projectUnits.map((u) => u.Id);
  const unitMap = new Map(projectUnits.map((u) => [u.Id, u.get({ plain: true })]));

  if (unitIds.length === 0) return [];

  const userProjectAssignments = await db.userProjects.findAll({
    where: {
      projectId: { [Op.in]: unitIds },
    },
    include: [
      {
        model: db.users,
        required: true,
        attributes: [
          "Id",
          "name",
          "username",
          "email",
          "phoneNumber",
          "firstName",
          "lastName",
        ],
        include: [{ model: db.roles, as: "role", attributes: ["name"] }],
      },
    ],
    order: [
      ["userId", "ASC"],
      ["createdAt", "DESC"],
    ],
  });

  const grouped = new Map();

  for (const up of userProjectAssignments) {
    const upPlain = up.get({ plain: true });
    const user = upPlain.user;
    if (!user) continue;

    const roleName = user.role?.name;
    let officerType = null;
    if (roleName === FIELD_OFFICER_ROLE_NAME) {
      officerType = "FIELD_OFFICER";
    } else if (roleName === DISTRICT_OFFICER_ROLE_NAME) {
      officerType = "DISTRICT_OFFICER";
    }

    if (!officerType) continue;

    const key = `${up.userId}__${officerType}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        officerId: up.userId,
        officerType,
        officer: user,
        assignments: [],
      });
    }

    const unitDetails = unitMap.get(up.projectId);
    if (unitDetails) {
      grouped.get(key).assignments.push({
        Id: up.Id,
        projectUnitId: up.projectId,
        officerId: up.userId,
        officerType,
        remarks: up.remarks || null,
        isActive: true,
        createdAt: up.createdAt,
        updatedAt: up.updatedAt,
        projectUnit: {
          Id: unitDetails.Id,
          projectId,
          unitId: unitDetails.unitId,
          unitCode: unitDetails.unitCode,
          titleOrProjectName: unitDetails.titleOrProjectName,
        },
      });
    }
  }

  const groups = Array.from(grouped.values());

  return Promise.all(
    groups.map(async (group) => ({
      ...group,
      officer: await decryptOfficerUserForResponse(group.officer),
    }))
  );
};

const getProjectById = async (projectId) => {
  if (!projectId) return null;

  // Resolve the canonical project primary key ID first
  let canonicalId = null;

  // 1. Check if the provided projectId exists as projects.Id
  const projectExists = await projects.findOne({
    where: { Id: projectId },
    attributes: ["Id"]
  });

  if (projectExists) {
    canonicalId = projectExists.Id;
  } else {
    // 2. Check if it's a unitId or unitCode from projectUnitDetails
    const unitRecordByUnitId = await db.projectUnitDetails.findOne({
      where: {
        [db.Sequelize.Op.or]: [
          { unitId: projectId },
          { unitCode: projectId }
        ]
      },
      attributes: ["projectId"]
    });
    if (unitRecordByUnitId) {
      canonicalId = unitRecordByUnitId.projectId;
    } else {
      // 3. Check if it matches projectUnitDetails primary key (Id)
      const unitRecordByPk = await db.projectUnitDetails.findByPk(projectId, {
        attributes: ["projectId"]
      });
      if (unitRecordByPk) {
        canonicalId = unitRecordByPk.projectId;
      } else {
        // 4. Check if it matches projectUniqueId
        const projectByUniqueId = await projects.findOne({
          where: { projectUniqueId: projectId },
          attributes: ["Id"]
        });
        if (projectByUniqueId) {
          canonicalId = projectByUniqueId.Id;
        }
      }
    }
  }

  if (!canonicalId) return null;

  const cacheKey = `pms:project:detail:${canonicalId}`;
  const cached = await redisService.get(cacheKey);
  if (cached) return cached;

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
    { model: db.financialYears, as: "approvalFinancialYear" },
  ];

  const result = await projects.findByPk(canonicalId, {
    include,
  });

  // Fetch attachments separately (polymorphic) using the resolved project's primary key
  if (result) {
    const resolvedProjectId = result.Id;
    const projectAttachments = await db.attachments.findAll({
      where: { entityId: resolvedProjectId, entityType: "Project" },
    });
    result.dataValues.attachments = projectAttachments;
  }

  const plainResult = result ? (result.get ? result.get({ plain: true }) : result) : null;

  if (plainResult) {
    // 1. Find matched unit (by unitId, unitCode, or primary key Id)
    let matchedUnit = null;
    if (plainResult.unitDetails && plainResult.unitDetails.length > 0) {
      matchedUnit = plainResult.unitDetails.find(u => 
        (u.unitId && u.unitId === projectId) || 
        (u.unitCode && u.unitCode === projectId) || 
        (u.Id && u.Id === projectId)
      );

      const fallbackUnit = matchedUnit || plainResult.unitDetails[0];

      if (fallbackUnit) {
        if (!plainResult.projectName) plainResult.projectName = fallbackUnit.titleOrProjectName || null;
        if (!plainResult.address) plainResult.address = fallbackUnit.completeAddress || fallbackUnit.address || null;
        if (!plainResult.pincode) plainResult.pincode = fallbackUnit.pincode || null;
        if (!plainResult.lat) plainResult.lat = fallbackUnit.lat || null;
        if (!plainResult.lng) plainResult.lng = fallbackUnit.lng || null;
        if (!plainResult.blockTownName) plainResult.blockTownName = fallbackUnit.blockTownName || (fallbackUnit.block && fallbackUnit.block.name) || null;
        if (!plainResult.districtName) plainResult.districtName = fallbackUnit.unitDistrictName || (fallbackUnit.district && fallbackUnit.district.name) || null;
        if (!plainResult.stateName) plainResult.stateName = fallbackUnit.unitStateName || (fallbackUnit.state && fallbackUnit.state.name) || null;
        if (!plainResult.proposingDeptName) plainResult.proposingDeptName = fallbackUnit.proposingDeptName || fallbackUnit.organization || fallbackUnit.departmentName || null;
        if (!plainResult.unit_cost) plainResult.unit_cost = fallbackUnit.unitCost ? parseFloat(fallbackUnit.unitCost) : null;
        if (!plainResult.projectDurationMonths) plainResult.projectDurationMonths = fallbackUnit.projectDurationMonths || (fallbackUnit.projectDuration ? parseInt(fallbackUnit.projectDuration, 10) : null);
        if (!plainResult.expectedCompletionDate) plainResult.expectedCompletionDate = fallbackUnit.expectedDateOfCompletion || null;
        if (plainResult.whetherNewProject === null || plainResult.whetherNewProject === undefined) {
          plainResult.whetherNewProject = fallbackUnit.whetherNewProject ?? null;
        }
        if (plainResult.whetherLandAvailable === null || plainResult.whetherLandAvailable === undefined) {
          plainResult.whetherLandAvailable = fallbackUnit.whetherLandAvailable ?? null;
        }
        if (!plainResult.status) plainResult.status = fallbackUnit.stateOfWork || plainResult.currentLevelStatus || null;
      }
    }

    // 2. Relation fallbacks for district and state names if they are still null
    if (!plainResult.districtName && plainResult.district) {
      plainResult.districtName = plainResult.district.districtName || plainResult.district.name || null;
    }
    if (!plainResult.stateName && plainResult.state) {
      plainResult.stateName = plainResult.state.name || null;
    }

    // 3. Fallback for year from approvalFinancialYear
    if (!plainResult.year && plainResult.approvalFinancialYear) {
      plainResult.year = plainResult.approvalFinancialYear.value || null;
    }

    // 4. Fallback for unitCount and howManyLocations if null
    if (!plainResult.unitCount) {
      plainResult.unitCount = (plainResult.unitDetails && plainResult.unitDetails.length) || (plainResult.nUnits ? parseFloat(plainResult.nUnits) : null);
    }
    if (!plainResult.howManyLocations) {
      plainResult.howManyLocations = plainResult.unitDetails ? String(plainResult.unitDetails.length) : null;
    }

    // 5. Expose the matched unit details at the root level of the response
    plainResult.matchedUnit = matchedUnit || null;
  }

  await redisService.set(cacheKey, plainResult, 600);
  return plainResult;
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
  getProjectDisplayStatusValues,
  getProjectDynamicFields,
  getIncompleteProjectsByStateId,
  getMilestoneList,
  assignProjectUnitOfficer,
  assignFieldOfficer,
  editFieldOfficer,
  getProjectAssignments,
  getProjectUnitsWithActiveOfficers,
  getProjectUnitAssignmentGroups,
  PROJECT_UNIT_OFFICER_TYPES,
  PROJECT_UNIT_ASSIGN_FILTERS,
  getProjectById,
  checkProjectsFilled,
  invalidateProjectCache
};
