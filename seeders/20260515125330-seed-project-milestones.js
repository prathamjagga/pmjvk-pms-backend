"use strict";

const utils = require("../utils/generateUniqueId");

module.exports = {
  async up(queryInterface, Sequelize) {
    // Get projects that have financial funds > 0
    const projects = await queryInterface.sequelize.query(
      `
      SELECT p."Id", fd."totalProjectCost"
      FROM "projects" p
      JOIN "projectFinancialDetails" fd ON p."Id" = fd."projectId"
      WHERE (
        (COALESCE(fd."centralSupport", 0) - COALESCE(fd."totalCentralUcReceived", 0) + COALESCE(fd."total_billed_amount", 0)) +
        (COALESCE(fd."stateSupport", 0) - COALESCE(fd."totalStateUcReceived", 0) + COALESCE(fd."total_billed_amount", 0))
      ) > 0
      LIMIT 50
      `,
      { type: Sequelize.QueryTypes.SELECT }
    );

    if (!projects || projects.length === 0) {
      console.log("No funded projects found to seed milestones for.");
      return;
    }

    const now = new Date();
    const allMilestones = [];

    const milestoneTemplates = [
      { name: "Site Survey & Planning", desc: "Detailed site survey and architectural planning.", status: "Completed", progress: 100, costFraction: 0.10 },
      { name: "Foundation Work", desc: "Excavation and foundation laying.", status: "Completed", progress: 100, costFraction: 0.25 },
      { name: "Superstructure - Phase 1", desc: "Wall construction up to lintel level.", status: "In Progress", progress: 50, costFraction: 0.30 },
      { name: "Roofing & Plastering", desc: "Roof slab casting and internal plastering.", status: "Pending", progress: 0, costFraction: 0.20 },
      { name: "Finishing & Handover", desc: "Painting, electrical fitting and final handover.", status: "Pending", progress: 0, costFraction: 0.15 }
    ];

    for (const project of projects) {
      const projectId = project.Id;
      
      // Check if project already has milestones to avoid cluttering
      const [existing] = await queryInterface.sequelize.query(
        'SELECT "Id" FROM "projectMilestones" WHERE "projectId" = ? LIMIT 1',
        { replacements: [projectId], type: Sequelize.QueryTypes.SELECT }
      );
      if (existing) continue;

      const totalCost = Number(project.totalProjectCost) || 10000000; // 1 Crore default

      milestoneTemplates.forEach((tpl, idx) => {
        const start = new Date(now);
        start.setDate(start.getDate() - (idx + 1) * 15);
        const target = new Date(now);
        target.setDate(target.getDate() + (idx + 1) * 30);

        const cost = totalCost * tpl.costFraction;

        allMilestones.push({
          Id: utils.genrateUUI(),
          projectId,
          milestoneName: tpl.name,
          milestoneDescription: tpl.desc,
          milestoneStartDate: start.toISOString().slice(0, 10),
          milestoneTargetDate: target.toISOString().slice(0, 10),
          status: tpl.status,
          progress: tpl.progress,
          cost: cost,
          createdBy: "SYSTEM_FUNDED",
          updatedBy: "SYSTEM_FUNDED",
          createdAt: now,
          updatedAt: now
        });
      });
    }

    if (allMilestones.length > 0) {
      await queryInterface.bulkInsert("projectMilestones", allMilestones);
      console.log(`Successfully seeded ${allMilestones.length} milestones for ${projects.length} funded projects.`);
    } else {
      console.log("All funded projects already have milestones.");
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete("projectMilestones", { createdBy: "SYSTEM_FUNDED" }, {});
  },
};
