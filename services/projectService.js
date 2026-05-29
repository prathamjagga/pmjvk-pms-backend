const db = require("../models");
const projects = db.projects;
const { generateProjectUniqueId } = require("../utils/projectUniqueId");
const { Op } = db.Sequelize;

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
  stateId = null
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

  // Only show projects that have at least one milestone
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

  // Transform to flat structure for backward compatibility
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
    return { Id: project.Id };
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
};
