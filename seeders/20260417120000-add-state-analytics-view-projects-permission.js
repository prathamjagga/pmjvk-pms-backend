"use strict";

const utils = require("../utils/generateUniqueId");
const randomId = () => utils.genrateUUI();

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    const [modRows] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appModules" WHERE slug = 'state-analytics' LIMIT 1`
    );
    if (!modRows.length) {
      console.warn('Module "state-analytics" not found; skipping view_projects_analytics seeder.');
      return;
    }
    const moduleId = modRows[0].Id;

    const permSlug = "view_projects_analytics";
    const [existingPerm] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appPermissions" WHERE slug = '${permSlug}' LIMIT 1`
    );

    let permissionId;
    if (existingPerm.length > 0) {
      permissionId = existingPerm[0].Id;
      console.log(`Permission "${permSlug}" already exists (Id: ${permissionId}), skipping insert.`);
    } else {
      permissionId = randomId();
      await queryInterface.bulkInsert("appPermissions", [
        {
          Id: permissionId,
          moduleId,
          name: "View Projects (Analytics)",
          slug: permSlug,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
      ]);
      console.log(`Inserted appPermission "${permSlug}" under state-analytics.`);
    }

    const [exportPermRows] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appPermissions" WHERE slug = 'export_reports_analytics' LIMIT 1`
    );
    const roleIdsToGrant = new Set();

    if (exportPermRows.length > 0) {
      const exportPermId = exportPermRows[0].Id;
      const [exportRoleRows] = await queryInterface.sequelize.query(
        `SELECT DISTINCT "roleId" FROM "rolePermissions" WHERE "permissionId" = '${exportPermId}'`
      );
      for (const row of exportRoleRows) {
        roleIdsToGrant.add(row.roleId);
      }
    }

    const [coreRoles] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "roles" WHERE label IN ('Ad', 'SA', 'MA', 'CA')`
    );
    for (const row of coreRoles) {
      roleIdsToGrant.add(row.Id);
    }

    const rolePermRecords = [];
    for (const roleId of roleIdsToGrant) {
      const [ex] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "rolePermissions" 
         WHERE "roleId" = '${roleId}' AND "moduleId" = '${moduleId}' AND "permissionId" = '${permissionId}'`
      );
      if (ex.length === 0) {
        rolePermRecords.push({
          Id: randomId(),
          roleId,
          moduleId,
          permissionId: permissionId,
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    if (rolePermRecords.length > 0) {
      await queryInterface.bulkInsert("rolePermissions", rolePermRecords);
      console.log(`Granted "${permSlug}" to ${rolePermRecords.length} role(s).`);
    } else {
      console.log(`All target roles already have "${permSlug}".`);
    }
  },

  async down(queryInterface, Sequelize) {
    const [permRows] = await queryInterface.sequelize.query(
      `SELECT "Id", "moduleId" FROM "appPermissions" WHERE slug = 'view_projects_analytics' LIMIT 1`
    );
    if (!permRows.length) return;

    const { Id: permissionId, moduleId } = permRows[0];
    await queryInterface.sequelize.query(
      `DELETE FROM "rolePermissions" WHERE "permissionId" = '${permissionId}'`
    );
    await queryInterface.sequelize.query(
      `DELETE FROM "appPermissions" WHERE "Id" = '${permissionId}'`
    );
    console.log(`Removed view_projects_analytics permission and its role assignments (moduleId ${moduleId}).`);
  },
};
