const db = require("../models");
const projects = db.projects;
const { generateProjectUniqueId } = require("../utils/projectUniqueId");

// Helper function to sync one-to-many relations
const syncOneToManyRelation = async (Model, projectId, newItems, createdBy, updatedBy, transaction) => {
  if (newItems === undefined) return;

  const existingItems = await Model.findAll({
    where: { projectId },
    transaction,
  });

  const existingIds = new Set(existingItems.map((item) => item.Id));
  const newIds = new Set(newItems.filter((item) => item.Id).map((item) => item.Id));

  // Items to delete (exist in DB but not in new data)
  const toDelete = existingItems.filter((item) => !newIds.has(item.Id));
  if (toDelete.length > 0) {
    await Model.destroy({
      where: { Id: toDelete.map((item) => item.Id) },
      transaction,
    });
  }

  // Items to create or update
  for (const item of newItems) {
    if (item.Id && existingIds.has(item.Id)) {
      // Update existing
      const { Id, ...updateData } = item;
      await Model.update(
        { ...updateData, updatedBy },
        { where: { Id }, transaction }
      );
    } else {
      // Create new
      const { Id, ...createData } = item;
      await Model.create(
        { ...createData, projectId, createdBy, updatedBy },
        { transaction }
      );
    }
  }
};

// Helper function to sync attachments (polymorphic)
const syncAttachments = async (entityId, entityType, newAttachments, createdBy, updatedBy, transaction) => {
  if (!Array.isArray(newAttachments) || newAttachments.length === 0) return;

  const existingAttachments = await db.attachments.findAll({
    where: { entityId, entityType },
    transaction,
  });

  const existingIds = new Set(existingAttachments.map((att) => att.Id));
  const newIds = new Set(newAttachments.filter((att) => att.Id).map((att) => att.Id));

  // Items to delete (exist in DB but not in new data)
  const toDelete = existingAttachments.filter((att) => !newIds.has(att.Id));
  if (toDelete.length > 0) {
    await db.attachments.destroy({
      where: { Id: toDelete.map((att) => att.Id) },
      transaction,
    });
  }

  // Items to create or update
  for (const attachment of newAttachments) {
    if (attachment.Id && existingIds.has(attachment.Id)) {
      // Update existing
      const { Id, createdBy: _dropCreatedBy, updatedBy: _dropUpdatedBy, ...updateData } = attachment;
      await db.attachments.update(
        { ...updateData, updatedBy },
        { where: { Id }, transaction }
      );
    } else {
      // Create new
      const { Id, createdBy: _dropCreatedBy, updatedBy: _dropUpdatedBy, ...createData } = attachment;
      await db.attachments.create(
        { ...createData, entityId, entityType, createdBy, updatedBy },
        { transaction }
      );
    }
  }
};

const PROJECT_UNIT_OFFICER_TYPES = {
  DISTRICT_OFFICER: "DISTRICT_OFFICER",
  FIELD_OFFICER: "FIELD_OFFICER",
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

const createProject = async (projectData) => {
  const transaction = await db.sequelize.transaction();
  
  try {
    const {
      landDetails,
      contactDetails,
      tenderDetails,
      financialDetails,
      contractor,
      fundingPartners,
      projectMilestones,
      unitDetails,
      attachments,
      createdBy,
      updatedBy,
      projectUniqueId: _droppedCreate,
      ...projectFields
    } = projectData;

    // Generate projectUniqueId using district, sector and financialDetails.baseFinancialYearId
    const baseFinancialYearId = financialDetails?.baseFinancialYearId;
    if (projectFields.districtId && projectFields.sectorId && baseFinancialYearId) {
      const projectUniqueId = await generateProjectUniqueId(
        projectFields.districtId,
        projectFields.sectorId,
        baseFinancialYearId,
        transaction
      );
      if (projectUniqueId) {
        projectFields.projectUniqueId = projectUniqueId;
      }
    }

    if (contractor) {
      const createdContractor = await db.contractors.create(
        {
          name: contractor.name,
          ifscCode: contractor.ifscCode,
          bankName: contractor.bankName,
          panNumber: contractor.panNumber,
          accountNumber: contractor.accountNumber,
        },
        { transaction }
      );
      projectFields.contractorId = createdContractor.Id;
    }

    // Create main project record
    const project = await projects.create(
      {
        ...projectFields,
        createdBy,
        updatedBy,
      },
      { transaction }
    );

    const projectId = project.Id;

    // Create one-to-one relations
    if (landDetails) {
      await db.projectLandDetails.create(
        { projectId, ...landDetails, createdBy, updatedBy },
        { transaction }
      );
    }

    if (contactDetails) {
      await db.projectContactDetails.create(
        { projectId, ...contactDetails, createdBy, updatedBy },
        { transaction }
      );
    }

    if (tenderDetails) {
      await db.projectTenderDetails.create(
        { projectId, ...tenderDetails, createdBy, updatedBy },
        { transaction }
      );
    }

    if (financialDetails) {
      await db.projectFinancialDetails.create(
        { projectId, ...financialDetails, createdBy, updatedBy },
        { transaction }
      );
    }

    // Create one-to-many relations
    if (Array.isArray(fundingPartners) && fundingPartners.length > 0) {
      const partnersData = fundingPartners.map((partner) => ({
        projectId,
        name: partner.name,
        fundingValue: partner.fundingValue,
        createdBy,
        updatedBy,
      }));
      await db.projectFundingPartners.bulkCreate(partnersData, { transaction });
    }

    if (Array.isArray(projectMilestones) && projectMilestones.length > 0) {
      const milestonesData = projectMilestones.map((milestone) => ({
        projectId,
        milestoneName: milestone.milestoneName,
        milestoneDescription: milestone.milestoneDescription,
        milestoneStartDate: milestone.milestoneStartDate,
        milestoneTargetDate: milestone.milestoneTargetDate,
        status: milestone.status,
        progress: milestone.progress || 0,
        createdBy,
        updatedBy,
      }));
      await db.projectMilestones.bulkCreate(milestonesData, { transaction });
    }

    if (Array.isArray(unitDetails) && unitDetails.length > 0) {
      const unitsData = unitDetails.map((unit) => ({
        projectId,
        areaTypeId: unit.areaTypeId,
        blockId: unit.blockId,
        pincode: unit.pincode,
        titleOrProjectName: unit.titleOrProjectName,
        departmentName: unit.departmentName,
        address: unit.address,
        unitCost: unit.unitCost,
        projectDurationMonths: unit.projectDurationMonths,
        createdBy,
        updatedBy,
      }));
      await db.projectUnitDetails.bulkCreate(unitsData, { transaction });
    }

    // Sync attachments
    if (Array.isArray(attachments) && attachments.length > 0) {
      await syncAttachments(projectId, "Project", attachments, createdBy, updatedBy, transaction);
    }

    await transaction.commit();

    // Fetch complete project with all relations
    const createdProject = await projects.findByPk(projectId, {
      include: [
        { model: db.projectLandDetails, as: "landDetails" },
        { model: db.projectContactDetails, as: "contactDetails" },
        { model: db.projectTenderDetails, as: "tenderDetails" },
        { model: db.projectFinancialDetails, as: "financialDetails" },
        { model: db.contractors, as: "contractor", required: false },
        { model: db.projectFundingPartners, as: "fundingPartners" },
        { model: db.projectMilestones, as: "projectMilestones" },
        { model: db.projectUnitDetails, as: "unitDetails" },
      ],
    });

    // Fetch attachments separately (polymorphic)
    if (createdProject) {
      const projectAttachments = await db.attachments.findAll({
        where: { entityId: projectId, entityType: "Project" },
      });
      createdProject.dataValues.attachments = projectAttachments;
    }

    return createdProject;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

const updateProject = async (projectId, projectData) => {
  const transaction = await db.sequelize.transaction();
  
  try {
    const existingProject = await projects.findByPk(projectId, { transaction });
    if (!existingProject) {
      throw new Error(`Project not found with id ${projectId}`);
    }

    const existingFinancialDetails = await db.projectFinancialDetails.findOne({
      where: { projectId },
      transaction,
    });

    const {
      landDetails,
      contactDetails,
      tenderDetails,
      financialDetails,
      contractor,
      fundingPartners,
      projectMilestones,
      unitDetails,
      attachments,
      updatedBy,
      projectUniqueId: _droppedUpdate,
      ...projectFields
    } = projectData;

    // Regenerate projectUniqueId only if district, sector or financialDetails.baseFinancialYearId changed
    const districtChanged = projectFields.districtId !== undefined && projectFields.districtId !== existingProject.districtId;
    const sectorChanged = projectFields.sectorId !== undefined && projectFields.sectorId !== existingProject.sectorId;
    const baseFyChanged = financialDetails?.baseFinancialYearId !== undefined && financialDetails.baseFinancialYearId !== existingFinancialDetails?.baseFinancialYearId;
    const shouldRegenerateUniqueId = districtChanged || sectorChanged || baseFyChanged;

    if (shouldRegenerateUniqueId) {
      const districtId = projectFields.districtId !== undefined ? projectFields.districtId : existingProject.districtId;
      const sectorId = projectFields.sectorId !== undefined ? projectFields.sectorId : existingProject.sectorId;
      const baseFinancialYearId = financialDetails?.baseFinancialYearId !== undefined ? financialDetails.baseFinancialYearId : existingFinancialDetails?.baseFinancialYearId;
      if (districtId && sectorId && baseFinancialYearId) {
        const projectUniqueId = await generateProjectUniqueId(
          districtId,
          sectorId,
          baseFinancialYearId,
          transaction
        );
        if (projectUniqueId) {
          projectFields.projectUniqueId = projectUniqueId;
        }
      }
    }

    // Update main project record
    if (Object.keys(projectFields).length > 0) {
      await projects.update(
        { ...projectFields, updatedBy },
        { where: { Id: projectId }, transaction }
      );
    }

    // Upsert one-to-one relations
    if (landDetails) {
      await db.projectLandDetails.upsert(
        { projectId, ...landDetails, updatedBy },
        { transaction }
      );
    }

    if (contactDetails) {
      await db.projectContactDetails.upsert(
        { projectId, ...contactDetails, updatedBy },
        { transaction }
      );
    }

    if (tenderDetails) {
      await db.projectTenderDetails.upsert(
        { projectId, ...tenderDetails, updatedBy },
        { transaction }
      );
    }

    if (financialDetails) {
      await db.projectFinancialDetails.upsert(
        { projectId, ...financialDetails, updatedBy },
        { transaction }
      );
    }

    if (contractor) {
      if (existingProject.contractorId) {
        await db.contractors.update(
          {
            name: contractor.name,
            ifscCode: contractor.ifscCode,
            bankName: contractor.bankName,
            panNumber: contractor.panNumber,
            accountNumber: contractor.accountNumber,
          },
          {
            where: { Id: existingProject.contractorId },
            transaction,
          }
        );
      } else {
        const createdContractor = await db.contractors.create(
          {
            name: contractor.name,
            ifscCode: contractor.ifscCode,
            bankName: contractor.bankName,
            panNumber: contractor.panNumber,
            accountNumber: contractor.accountNumber,
          },
          { transaction }
        );
        projectFields.contractorId = createdContractor.Id;
        await projects.update(
          { contractorId: createdContractor.Id, updatedBy },
          { where: { Id: projectId }, transaction }
        );
      }
    }

    // Sync one-to-many relations (smart diff)
    await syncOneToManyRelation(
      db.projectFundingPartners,
      projectId,
      fundingPartners,
      existingProject.createdBy,
      updatedBy || existingProject.createdBy,
      transaction
    );

    await syncOneToManyRelation(
      db.projectMilestones,
      projectId,
      projectMilestones,
      existingProject.createdBy,
      updatedBy || existingProject.createdBy,
      transaction
    );

    await syncOneToManyRelation(
      db.projectUnitDetails,
      projectId,
      unitDetails,
      existingProject.createdBy,
      updatedBy || existingProject.createdBy,
      transaction
    );

    // Sync attachments
    if (Array.isArray(attachments)) {
      await syncAttachments(projectId, "Project", attachments, existingProject.createdBy, updatedBy || existingProject.createdBy, transaction);
    }

    await transaction.commit();

    // Fetch complete updated project with all relations
    const updatedProject = await projects.findByPk(projectId, {
      include: [
        { model: db.projectLandDetails, as: "landDetails" },
        { model: db.projectContactDetails, as: "contactDetails" },
        { model: db.projectTenderDetails, as: "tenderDetails" },
        { model: db.projectFinancialDetails, as: "financialDetails" },
        { model: db.contractors, as: "contractor", required: false },
        { model: db.projectFundingPartners, as: "fundingPartners" },
        { model: db.projectMilestones, as: "projectMilestones" },
        { model: db.projectUnitDetails, as: "unitDetails" },
      ],
    });

    // Fetch attachments separately (polymorphic)
    if (updatedProject) {
      const projectAttachments = await db.attachments.findAll({
        where: { entityId: projectId, entityType: "Project" },
      });
      updatedProject.dataValues.attachments = projectAttachments;
    }

    return updatedProject;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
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

  // Only show projects that have at least one milestone
  andConditions.push(
    db.sequelize.literal(
      `EXISTS (SELECT 1 FROM "projectMilestones" pm WHERE pm."projectId" = "projects"."Id")`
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

module.exports = {
  getAllProjects,
  getProjectById,
  createProject,
  updateProject,
  syncOneToManyRelation,
  getProjectList,
  getIncompleteProjectsByStateId,
  getMilestoneList,
  assignProjectUnitOfficer,
  getProjectUnitsWithActiveOfficers,
  getProjectUnitAssignmentGroups,
  PROJECT_UNIT_OFFICER_TYPES,
  PROJECT_UNIT_ASSIGN_FILTERS,
};
