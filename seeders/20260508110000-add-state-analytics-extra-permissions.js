"use strict";

const utils = require("../utils/generateUniqueId");
const randomId = () => utils.genrateUUI();

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    // 1. Get Module ID for 'state-analytics'
    const [modRows] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appModules" WHERE slug = 'state-analytics' LIMIT 1`
    );
    if (!modRows.length) {
      console.warn('Module "state-analytics" not found; skipping seeder.');
      return;
    }
    const moduleId = modRows[0].Id;

    // 2. Define new permissions
    const newPermissions = [
      { name: "MileStones", slug: "milestones_analytics" },
      { name: "Raised Vouchers", slug: "raised_vouchers_analytics" },
      { name: "Add Vouchers", slug: "add_vouchers_analytics" },
      { name: "Project Cards", slug: "project_cards_analytics" },
      { name: "Unit Completion", slug: "unit_completion_analytics" },
      { name: "F&P Progress", slug: "fp_progress_analytics" },
      { name: "Block Wise Project", slug: "block_wise_project_analytics" },
      { name: "Critical Projects", slug: "critical_projects_analytics" },
    ];

    const permissionRecords = [];
    const permissionIds = [];

    for (const perm of newPermissions) {
      const [existingPerm] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE slug = '${perm.slug}' LIMIT 1`
      );

      if (existingPerm.length > 0) {
        console.log(`Permission "${perm.slug}" already exists, skipping insert.`);
        permissionIds.push(existingPerm[0].Id);
      } else {
        const permissionId = randomId();
        permissionRecords.push({
          Id: permissionId,
          moduleId,
          name: perm.name,
          slug: perm.slug,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        });
        permissionIds.push(permissionId);
      }
    }

    if (permissionRecords.length > 0) {
      await queryInterface.bulkInsert("appPermissions", permissionRecords);
      console.log(`Inserted ${permissionRecords.length} new permissions under state-analytics.`);
    }

    // 3. Grant these permissions to core roles
    const [coreRoles] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "roles" WHERE label IN ('Ad', 'SA', 'MA', 'CA')`
    );

    const rolePermRecords = [];
    for (const role of coreRoles) {
      for (const permId of permissionIds) {
        const [ex] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "rolePermissions" 
           WHERE "roleId" = '${role.Id}' AND "moduleId" = '${moduleId}' AND "permissionId" = '${permId}'`
        );
        if (ex.length === 0) {
          rolePermRecords.push({
            Id: randomId(),
            roleId: role.Id,
            moduleId,
            permissionId: permId,
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    }

    if (rolePermRecords.length > 0) {
      await queryInterface.bulkInsert("rolePermissions", rolePermRecords);
      console.log(`Granted new permissions to ${coreRoles.length} core roles.`);
    } else {
      console.log(`All target roles already have these permissions.`);
    }
  },

  async down(queryInterface, Sequelize) {
    const slugs = [
      "milestones_analytics",
      "raised_vouchers_analytics",
      "add_vouchers_analytics",
      "project_cards_analytics",
      "unit_completion_analytics",
      "fp_progress_analytics",
      "block_wise_project_analytics",
      "critical_projects_analytics",
    ];

    const [permRows] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appPermissions" WHERE slug IN ('${slugs.join("','")}')`
    );

    if (permRows.length > 0) {
      const permIds = permRows.map(p => p.Id);
      await queryInterface.sequelize.query(
        `DELETE FROM "rolePermissions" WHERE "permissionId" IN ('${permIds.join("','")}')`
      );
      await queryInterface.sequelize.query(
        `DELETE FROM "appPermissions" WHERE "Id" IN ('${permIds.join("','")}')`
      );
      console.log(`Removed ${permRows.length} permissions and their role assignments.`);
    }
  },
};
