"use strict";

const utils = require("../utils/generateUniqueId");

module.exports = {
  async up(queryInterface, Sequelize) {
    // Pick one random project (Postgres)
    const [project] = await queryInterface.sequelize.query(
      `
      SELECT "Id"
      FROM "projects"
      ORDER BY RANDOM()
      LIMIT 1
      `,
      { type: Sequelize.QueryTypes.SELECT }
    );

    if (!project?.Id) {
      return;
    }

    const projectId = project.Id;
    const now = new Date();

    const milestoneIds = Array.from({ length: 7 }).map(() => utils.genrateUUI());

    const milestoneTemplates = [
      {
        milestoneName: "Site survey & layout finalization",
        milestoneDescription:
          "Site survey completed and layout drawings finalized with stakeholder sign-off.",
        status: "Completed",
        progress: 100,
      },
      {
        milestoneName: "Tender published & bid evaluation",
        milestoneDescription:
          "Tender published on portal and bids evaluated; L1 technical evaluation completed.",
        status: "Completed",
        progress: 100,
      },
      {
        milestoneName: "Work order issued & mobilization",
        milestoneDescription:
          "Work order to be issued to selected vendor; mobilization planned for next week.",
        status: "Pending",
        progress: 0,
      },
      {
        milestoneName: "Foundation works (Phase 1)",
        milestoneDescription:
          "Foundation and plinth level works to start after mobilization and site handover.",
        status: "Pending",
        progress: 0,
      },
      {
        milestoneName: "Superstructure works (RCC frame)",
        milestoneDescription:
          "Columns and slab casting in progress; material procurement and QA checks ongoing.",
        status: "In Progress",
        progress: 35,
      },
      {
        milestoneName: "External utilities shifting",
        milestoneDescription:
          "Utility shifting delayed due to pending approvals from local departments.",
        status: "Delayed",
        progress: 0,
      },
      {
        milestoneName: "Electrical substation readiness",
        milestoneDescription:
          "Substation execution delayed awaiting material dispatch and contractor remobilization.",
        status: "Delayed",
        progress: 0,
      },
    ];

    const milestones = milestoneIds.map((Id, idx) => {
      // spread dates a bit so ordering looks sane
      const start = new Date(now);
      start.setDate(start.getDate() - (idx + 1) * 7);
      const target = new Date(now);
      target.setDate(target.getDate() + (idx + 1) * 7);

      const tpl = milestoneTemplates[idx] || {
        milestoneName: `Milestone ${idx + 1}`,
        milestoneDescription: `Milestone ${idx + 1} for project ${projectId}`,
        status: "Pending",
        progress: 0,
      };

      return {
        Id,
        projectId,
        milestoneName: tpl.milestoneName,
        milestoneDescription: tpl.milestoneDescription,
        milestoneStartDate: start.toISOString().slice(0, 10),
        milestoneTargetDate: target.toISOString().slice(0, 10),
        status: tpl.status,
        progress: tpl.progress,
        createdBy: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: now,
      };
    });

    await queryInterface.bulkInsert("projectMilestones", milestones);

    const attachments = milestoneIds.flatMap((milestoneId) => [
      {
        Id: utils.genrateUUI(),
        entityId: milestoneId,
        entityType: "PROJECT_MILESTONE",
        attachmentType: "PROJECT_MILESTONE_PHOTO",
        name: "Photo1",
        path: "",
        createdBy: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: utils.genrateUUI(),
        entityId: milestoneId,
        entityType: "PROJECT_MILESTONE",
        attachmentType: "PROJECT_MILESTONE_PHOTO",
        name: "Photo2",
        path: "",
        createdBy: null,
        updatedBy: null,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await queryInterface.bulkInsert("attachments", attachments);
  },

  async down(queryInterface, Sequelize) {
    const { Op } = Sequelize;

    // Remove attachments created by this seeder
    await queryInterface.bulkDelete(
      "attachments",
      {
        entityType: "PROJECT_MILESTONE",
        attachmentType: "PROJECT_MILESTONE_PHOTO",
        name: { [Op.in]: ["Photo1", "Photo2"] },
        path: "",
      },
      {}
    );

    // Remove seeded milestones by name patterns
    await queryInterface.bulkDelete(
      "projectMilestones",
      {
        milestoneName: {
          [Op.in]: [
            "Site survey & layout finalization",
            "Tender published & bid evaluation",
            "Work order issued & mobilization",
            "Foundation works (Phase 1)",
            "Superstructure works (RCC frame)",
            "External utilities shifting",
            "Electrical substation readiness",
          ],
        },
      },
      {}
    );
  },
};

