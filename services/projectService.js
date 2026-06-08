const db = require("../models");
const projects = db.projects;
const { generateProjectUniqueId } = require("../utils/projectUniqueId");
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
  "Ministry Admin": ["State Agency", "UT"],
  "State Agency": ["District Agency", "District", "IA", "State Agency"],
  UT: ["District Agency", "District", "IA", "UT"],
  "District Agency": ["District Agency", "District"],
  District: ["District Agency", "District"],
  IA: ["IA"],
};

const ROLE_ADDITIONAL_SCOPE = {
  "Ministry Admin": [],
  "State Agency": ["state"],
  UT: ["state"],
  "District Agency": ["district"],
  District: ["district"],
  IA: ["district"],
};

const PROJECT_UNIT_OFFICER_TYPES = {
  DISTRICT_OFFICER: "DISTRICT_OFFICER",
  FIELD_OFFICER: "FIELD_OFFICER",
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
  onlyIncludeEligibleAmtProjects = "false",
  stateName = null,
  stateId = null
) => {
  const cacheKey = `pms:project:listv2:${actorId}:${search || ""}:${page}:${limit}:${onlyIncludeEligibleAmtProjects}:${stateName || ""}:${stateId || ""}`;
  const cached = await redisService.get(cacheKey);
  if (cached) return cached;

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
    const similarStateIds = await getSimilarStateIds(stateId);
    where.stateId = { [db.Sequelize.Op.in]: similarStateIds };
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
    // otherInfoJson — column pending on projects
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
    // landOwnedBy — column pending
    landArea,
    landAreaUnitId,
    landRemAcqPercent,
    likelyDatePendingLandAcq,
    // isFreeFromEncumrance — column pending
    // isDisputedLand — column pending
    projectStartDate,
    // projectEndDate — column pending on projects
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
    landArea,
    landAreaUnitId,
    landRemAcqPercent,
    likelyDatePendingLandAcq,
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
  // documents — ignored until implemented

  const contactFields = pickDefined({
    contactPersonName: payload.contactPersonName,
    contactPersonEmail: payload.contactPersonEmail,
    contactPhone: payload.contactPhone,
    contactPersonDesignation: payload.contactPersonDesignation,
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

const initProject = async (actorId) => {
  const transaction = await db.sequelize.transaction();

  try {
    const user = await db.users.findByPk(actorId, {
      attributes: ["Id", "roleId", "districtId", "stateId"],
      transaction,
    });

    const project = await projects.create(
      {
        createdBy: actorId,
        updatedBy: actorId,
        createdByRole: user?.roleId || null,
        createdByDistrict: user?.districtId || null,
        createdByState: user?.stateId || null,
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
}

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
        `Field Officer is already assigned for projectId(s): ${projectIdsWithFieldOfficer.join(
          ", "
        )}`
      );
      error.statusCode = 400;
      throw error;
    }

    const existingAssignmentsForUser = await db.userProjects.findAll({
      where: {
        userId,
        projectId: { [Op.in]: ids },
      },
      attributes: ["projectId"],
      transaction,
    });
    const existingProjectIdsForUser = new Set(
      existingAssignmentsForUser.map((row) => row.projectId)
    );

    const projectIdsToCreate = ids.filter(
      (id) => !existingProjectIdsForUser.has(id)
    );
    let created = [];

    if (projectIdsToCreate.length > 0) {
      created = await db.userProjects.bulkCreate(
        projectIdsToCreate.map((projectId) => ({
          userId,
          projectId,
          status: "ASSIGNED",
          remarks: remarks ?? null,
        })),
        { transaction, returning: true }
      );
    }

    // Assign to all project units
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
      // Find all existing assignments of Field Officers for these units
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

      // Create new unit assignments
      const unitOfficerPayload = unitIds.map((projectUnitId) => ({
        projectId: projectUnitId,
        userId,
        status: "ASSIGNED",
        remarks: remarks ?? null,
      }));

      await db.userProjects.bulkCreate(unitOfficerPayload, { transaction });
    }

    await transaction.commit();
    await Promise.all(ids.map((id) => invalidateProjectCache(id)));

    return {
      userId,
      createdCount: created.length,
      skippedCount: ids.length - created.length,
      assignments: created,
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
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
  const cacheKey = `pms:project:detail:${projectId}`;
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

  const plainResult = result ? (result.get ? result.get({ plain: true }) : result) : null;
  await redisService.set(cacheKey, plainResult, 600);
  return plainResult;
};

module.exports = {
  getAllProjects,
  saveProjectSection,
  createProjectDocument,
  initProject,
  getProjectList,
  getProjectListV2,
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
  invalidateProjectCache
};
