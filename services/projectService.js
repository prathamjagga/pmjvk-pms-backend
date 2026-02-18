const db = require("../models");
const projects = db.projects;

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

const getAllProjects = async () => {
  const result = await projects.findAll({
    include: [
      {
        model: db.projectMilestones,
        as: "projectMilestones",
      },
    ],
    order: [
      ["createdAt", "DESC"],
      ["updatedAt", "DESC"],
    ],
  });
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
      fundingPartners,
      projectMilestones,
      createdBy,
      updatedBy,
      ...projectFields
    } = projectData;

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
        milestoneDate: milestone.milestoneDate,
        status: milestone.status,
        progress: milestone.progress || 0,
        createdBy,
        updatedBy,
      }));
      await db.projectMilestones.bulkCreate(milestonesData, { transaction });
    }

    await transaction.commit();

    // Fetch complete project with all relations
    const createdProject = await projects.findByPk(projectId, {
      include: [
        { model: db.projectLandDetails, as: "landDetails" },
        { model: db.projectContactDetails, as: "contactDetails" },
        { model: db.projectTenderDetails, as: "tenderDetails" },
        { model: db.projectFinancialDetails, as: "financialDetails" },
        { model: db.projectFundingPartners, as: "fundingPartners" },
        { model: db.projectMilestones, as: "projectMilestones" },
      ],
    });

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
      await transaction.rollback();
      throw new Error("Project not found");
    }

    const {
      landDetails,
      contactDetails,
      tenderDetails,
      financialDetails,
      fundingPartners,
      projectMilestones,
      updatedBy,
      ...projectFields
    } = projectData;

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

    await transaction.commit();

    // Fetch complete updated project with all relations
    const updatedProject = await projects.findByPk(projectId, {
      include: [
        { model: db.projectLandDetails, as: "landDetails" },
        { model: db.projectContactDetails, as: "contactDetails" },
        { model: db.projectTenderDetails, as: "tenderDetails" },
        { model: db.projectFinancialDetails, as: "financialDetails" },
        { model: db.projectFundingPartners, as: "fundingPartners" },
        { model: db.projectMilestones, as: "projectMilestones" },
      ],
    });

    return updatedProject;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

module.exports = {
  getAllProjects,
  createProject,
  updateProject,
  syncOneToManyRelation,
};
