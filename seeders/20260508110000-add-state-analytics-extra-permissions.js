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

    // 2. Define new set of permissions (the only ones that should exist)
    const targetPermissions = [
      { name: "MileStones", slug: "milestones_analytics" },
      { name: "Project Cards", slug: "project_cards_analytics" },
      { name: "Unit Completion", slug: "unit_completion_analytics" },
      { name: "F&P Progress", slug: "fp_progress_analytics" },
      { name: "Block Wise Project", slug: "block_wise_project_analytics" },
      { name: "Critical Projects", slug: "critical_projects_analytics" },
      { name: "View Projects", slug: "view_projects_analytics" },
    ];

    const targetSlugs = targetPermissions.map(p => p.slug);

    // 3. CLEANUP: Delete any other permissions in this module that are NOT in the target list
    // This ensures "sirf itna hi permission rakhna hai"
    const [existingPerms] = await queryInterface.sequelize.query(
      `SELECT "Id", "slug" FROM "appPermissions" WHERE "moduleId" = '${moduleId}'`
    );

    const permsToDelete = existingPerms.filter(p => !targetSlugs.includes(p.slug));
    if (permsToDelete.length > 0) {
      const idsToDelete = permsToDelete.map(p => p.Id);
      await queryInterface.sequelize.query(
        `DELETE FROM "rolePermissions" WHERE "permissionId" IN ('${idsToDelete.join("','")}')`
      );
      await queryInterface.sequelize.query(
        `DELETE FROM "appPermissions" WHERE "Id" IN ('${idsToDelete.join("','")}')`
      );
      console.log(`Deleted ${permsToDelete.length} obsolete permissions from state-analytics.`);
    }

    // 4. INSERT/UPDATE permissions
    const permissionIds = [];
    for (const perm of targetPermissions) {
      const [ex] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE slug = '${perm.slug}' LIMIT 1`
      );

      let permissionId;
      if (ex.length > 0) {
        permissionId = ex[0].Id;
        console.log(`Permission "${perm.slug}" already exists.`);
      } else {
        permissionId = randomId();
        await queryInterface.bulkInsert("appPermissions", [
          {
            Id: permissionId,
            moduleId,
            name: perm.name,
            slug: perm.slug,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          },
        ]);
        console.log(`Inserted permission "${perm.slug}".`);
      }
      permissionIds.push(permissionId);
    }

    // 5. Grant these permissions to core roles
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
      console.log(`Granted permissions to ${coreRoles.length} core roles.`);
    }

    // 6. Add Export Vouchers to Vouchers module
    const [voucherModRows] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appModules" WHERE slug = 'vouchers' LIMIT 1`
    );
    if (voucherModRows.length > 0) {
      const voucherModuleId = voucherModRows[0].Id;
      const exportVoucherPerm = { name: "Export Vouchers", slug: "export_vouchers" };
      
      const [exVoucherPerm] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE slug = '${exportVoucherPerm.slug}' LIMIT 1`
      );

      let voucherPermId;
      if (exVoucherPerm.length > 0) {
        voucherPermId = exVoucherPerm[0].Id;
        console.log(`Permission "${exportVoucherPerm.slug}" already exists in vouchers.`);
      } else {
        voucherPermId = randomId();
        await queryInterface.bulkInsert("appPermissions", [
          {
            Id: voucherPermId,
            moduleId: voucherModuleId,
            name: exportVoucherPerm.name,
            slug: exportVoucherPerm.slug,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          },
        ]);
        console.log(`Inserted permission "${exportVoucherPerm.slug}" into vouchers module.`);
      }

      // Grant to core roles
      const voucherRolePermRecords = [];
      for (const role of coreRoles) {
        const [ex] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "rolePermissions" 
           WHERE "roleId" = '${role.Id}' AND "moduleId" = '${voucherModuleId}' AND "permissionId" = '${voucherPermId}'`
        );
        if (ex.length === 0) {
          voucherRolePermRecords.push({
            Id: randomId(),
            roleId: role.Id,
            moduleId: voucherModuleId,
            permissionId: voucherPermId,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      if (voucherRolePermRecords.length > 0) {
        await queryInterface.bulkInsert("rolePermissions", voucherRolePermRecords);
        console.log(`Granted Export Vouchers permission to ${coreRoles.length} core roles.`);
      }
    } else {
      console.warn('Module "vouchers" not found; skipping Export Vouchers permission.');
    }
  },

  async down(queryInterface, Sequelize) {
    // Reverting this seeder would ideally bring back the old ones, but since we deleted them, 
    // it's safer to just remove what we added.
    const slugs = [
      "milestones_analytics",
      "raised_vouchers_analytics",
      "add_vouchers_analytics",
      "project_cards_analytics",
      "unit_completion_analytics",
      "fp_progress_analytics",
      "block_wise_project_analytics",
      "critical_projects_analytics",
      "export_vouchers_analytics",
      "view_projects_analytics",
      "export_vouchers",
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
      console.log(`Removed the 10 state-analytics permissions.`);
    }
  },
};
