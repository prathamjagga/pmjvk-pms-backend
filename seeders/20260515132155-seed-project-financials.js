"use strict";

const utils = require("../utils/generateUniqueId");

module.exports = {
  async up(queryInterface, Sequelize) {
    // Get all projects
    const projects = await queryInterface.sequelize.query(
      'SELECT "Id" FROM "projects" LIMIT 100',
      { type: Sequelize.QueryTypes.SELECT }
    );

    if (!projects || projects.length === 0) {
      return;
    }

    const now = new Date();
    const financialRows = [];

    // Check existing project IDs in projectFinancialDetails to avoid unique constraint error
    const existingFds = await queryInterface.sequelize.query(
      'SELECT "projectId" FROM "projectFinancialDetails"',
      { type: Sequelize.QueryTypes.SELECT }
    );
    const existingProjectIds = new Set(existingFds.map(f => f.projectId));

    for (const project of projects) {
      if (existingProjectIds.has(project.Id)) continue;

      financialRows.push({
        Id: utils.genrateUUI(),
        projectId: project.Id,
        totalProjectCost: 10000000, // 1 Crore
        centralSupport: 6000000,    // 60 Lakh
        stateSupport: 4000000,      // 40 Lakh
        total_central_release: 0,
        total_state_release: 0,
        totalCentralUcReceived: 0,
        totalStateUcReceived: 0,
        total_billed_amount: 0,
        createdBy: "SYSTEM",
        updatedBy: "SYSTEM",
        createdAt: now,
        updatedAt: now
      });
    }

    if (financialRows.length > 0) {
      await queryInterface.bulkInsert("projectFinancialDetails", financialRows);
      console.log(`Seeded financial details for ${financialRows.length} projects.`);
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete("projectFinancialDetails", { createdBy: "SYSTEM" }, {});
  },
};
