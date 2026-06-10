"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const indexActions = [
      // projects
      { table: "projects", columns: ["districtId"], name: "projects_district_id" },
      { table: "projects", columns: ["stateId"], name: "projects_state_id" },
      { table: "projects", columns: ["projectSchemeId"], name: "projects_scheme_id" },
      { table: "projects", columns: ["refStatusId"], name: "projects_ref_status_id" },
      { table: "projects", columns: ["status"], name: "projects_status" },
      { table: "projects", columns: ["createdAt"], name: "projects_created_at" },

      // projectFinancialDetails
      { table: "projectFinancialDetails", columns: ["projectId"], name: "project_financial_details_project_id" },

      // projectUnitDetails
      { table: "projectUnitDetails", columns: ["projectId"], name: "project_unit_details_project_id" },
      { table: "projectUnitDetails", columns: ["blockId"], name: "project_unit_details_block_id" },
      { table: "projectUnitDetails", columns: ["stateId"], name: "project_unit_details_state_id" },
      { table: "projectUnitDetails", columns: ["districtId"], name: "project_unit_details_district_id" }
    ];

    for (const idx of indexActions) {
      try {
        console.log(`Creating index ${idx.name} on ${idx.table}...`);
        await queryInterface.addIndex(
          idx.table,
          idx.columns,
          { name: idx.name }
        );
        console.log(`Successfully created index ${idx.name}.`);
      } catch (err) {
        console.warn(`Could not create index ${idx.name}: ${err.message}`);
      }
    }
  },

  async down(queryInterface, Sequelize) {
    const indexActions = [
      { table: "projects", name: "projects_district_id" },
      { table: "projects", name: "projects_state_id" },
      { table: "projects", name: "projects_scheme_id" },
      { table: "projects", name: "projects_ref_status_id" },
      { table: "projects", name: "projects_status" },
      { table: "projects", name: "projects_created_at" },

      { table: "projectFinancialDetails", name: "project_financial_details_project_id" },

      { table: "projectUnitDetails", name: "project_unit_details_project_id" },
      { table: "projectUnitDetails", name: "project_unit_details_block_id" },
      { table: "projectUnitDetails", name: "project_unit_details_state_id" },
      { table: "projectUnitDetails", name: "project_unit_details_district_id" }
    ];

    for (const idx of indexActions) {
      try {
        console.log(`Removing index ${idx.name} from ${idx.table}...`);
        await queryInterface.removeIndex(
          idx.table,
          idx.name
        );
        console.log(`Successfully removed index ${idx.name}.`);
      } catch (err) {
        console.warn(`Could not remove index ${idx.name}: ${err.message}`);
      }
    }
  }
};
