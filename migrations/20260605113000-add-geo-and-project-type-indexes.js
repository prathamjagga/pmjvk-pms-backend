"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const indexActions = [
      { table: "districts", columns: ["stateId"], name: "districts_state_id_idx" },
      { table: "blocks", columns: ["districtId"], name: "blocks_district_id_idx" },
      { table: "blocks", columns: ["isAspirationalBlock"], name: "blocks_is_aspirational_block_idx" },
      { table: "projects", columns: ["projectTypeId"], name: "projects_project_type_id_idx" },
      { table: "projects", columns: ["yearApproval"], name: "projects_year_approval_idx" },
      { table: "projects", columns: ["sectorId"], name: "projects_sector_id_idx" },
      { table: "projectSubTypes", columns: ["projectTypeId"], name: "project_sub_types_project_type_id_idx" },
      { table: "projectTypes", columns: ["sectorId"], name: "project_types_sector_id_idx" }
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
      { table: "districts", name: "districts_state_id_idx" },
      { table: "blocks", name: "blocks_district_id_idx" },
      { table: "blocks", name: "blocks_is_aspirational_block_idx" },
      { table: "projects", name: "projects_project_type_id_idx" },
      { table: "projects", name: "projects_year_approval_idx" },
      { table: "projects", name: "projects_sector_id_idx" },
      { table: "projectSubTypes", name: "project_sub_types_project_type_id_idx" },
      { table: "projectTypes", name: "project_types_sector_id_idx" }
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
