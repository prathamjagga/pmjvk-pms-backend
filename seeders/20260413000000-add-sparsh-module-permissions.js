"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // 1. Get or Create SPARSH Module
      const [matchingModules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'sparsh' ORDER BY "createdAt" ASC`,
        { transaction }
      );

      let sparshModuleId;
      if (matchingModules.length > 0) {
        sparshModuleId = matchingModules[0].Id;
        // Cleanup duplicates if any
        if (matchingModules.length > 1) {
          const extraModuleIds = matchingModules.slice(1).map(m => m.Id);
          await queryInterface.sequelize.query(
            `DELETE FROM "appModules" WHERE "Id" IN (${extraModuleIds.map(id => `'${id}'`).join(',')})`,
            { transaction }
          );
        }
      } else {
        // Use a VERY SHORT ID (6 chars) to avoid "value too long" errors
        sparshModuleId = 'sparsh'; 
        await queryInterface.sequelize.query(
          `INSERT INTO "appModules" ("Id", name, slug, icon, "order", "isActive", "createdAt", "updatedAt") 
           VALUES ('${sparshModuleId}', 'SPARSH', 'sparsh', 'sparsh', 15, true, NOW(), NOW())`,
          { transaction }
        );
      }

      // 2. Define Granular Permissions
      const sparshPermissions = [
        { name: "View Uploaded Records", slug: "view_payment_file_list" },
        { name: "View Bill Management", slug: "view_bill_management_list" },
        { name: "View Summary Reports", slug: "view_summary_list" },
        { name: "SPARSH Dashboard", slug: "sparsh_dashboard" },
        { name: "SPARSH Upload", slug: "sparsh_upload" },
        { name: "SPARSH Download Excel", slug: "sparsh_download_excel" },
        { name: "SPARSH Link Project", slug: "sparsh_link_project" },
        { name: "SPARSH Approve/Reject", slug: "sparsh_approve_reject" }
      ];

      // Slugs to remove/migrate if found
      const deprecatedSlugs = [
        'view_sparsh', 
        'sparsh_download_summary',
        'view_payment_file_section',
        'view_summary_section'
      ];

      for (const p of sparshPermissions) {
        // Find existing permission by slug
        const [ex] = await queryInterface.sequelize.query(
          `SELECT "Id", "moduleId" FROM "appPermissions" WHERE slug = '${p.slug}'`,
          { transaction }
        );

        if (ex.length > 0) {
          const permId = ex[0].Id;
          // Ensure it's active and linked to the correct module
          await queryInterface.sequelize.query(
            `UPDATE "appPermissions" SET "moduleId" = '${sparshModuleId}', name = '${p.name}', "isActive" = true, "updatedAt" = NOW() WHERE "Id" = '${permId}'`,
            { transaction }
          );
        } else {
          // Check if we can rename a deprecated one to this new one (optional, but clean)
          const [dep] = await queryInterface.sequelize.query(
            `SELECT "Id" FROM "appPermissions" WHERE slug IN (${deprecatedSlugs.map(s => `'${s}'`).join(',')}) LIMIT 1`,
            { transaction }
          );

          if (dep.length > 0) {
            const oldId = dep[0].Id;
            await queryInterface.sequelize.query(
              `UPDATE "appPermissions" SET slug = '${p.slug}', name = '${p.name}', "moduleId" = '${sparshModuleId}', "isActive" = true, "updatedAt" = NOW() WHERE "Id" = '${oldId}'`,
              { transaction }
            );
            // Remove from deprecated list so we don't use it again
            const usedSlugIndex = deprecatedSlugs.findIndex(s => s === dep[0].slug);
            if (usedSlugIndex !== -1) deprecatedSlugs.splice(usedSlugIndex, 1);
          } else {
            // Insert entirely new with SHORT ID (max 15 chars)
            const newPermId = 'p_' + Math.random().toString(36).substr(2, 10);
            await queryInterface.sequelize.query(
              `INSERT INTO "appPermissions" ("Id", name, slug, "moduleId", "isActive", "createdAt", "updatedAt") 
               VALUES ('${newPermId}', '${p.name}', '${p.slug}', '${sparshModuleId}', true, NOW(), NOW())`,
              { transaction }
            );
          }
        }
      }

      // Cleanup remaining deprecated slugs
      if (deprecatedSlugs.length > 0) {
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE slug IN (${deprecatedSlugs.map(s => `'${s}'`).join(',')})`,
          { transaction }
        );
      }

      // 3. Grant all 8 permissions to core roles
      const coreRoleLabels = ['Ad', 'SA', 'MA', 'CA', 'DA', 'IA'];
      const [roles] = await queryInterface.sequelize.query(
        `SELECT "Id", label FROM roles WHERE label IN (${coreRoleLabels.map(l => `'${l}'`).join(',')})`,
        { transaction }
      );

      const [allSparshPerms] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE "moduleId" = '${sparshModuleId}'`,
        { transaction }
      );

      for (const role of roles) {
        for (const perm of allSparshPerms) {
          const [exists] = await queryInterface.sequelize.query(
            `SELECT "Id" FROM "rolePermissions" WHERE "roleId" = '${role.Id}' AND "permissionId" = '${perm.Id}'`,
            { transaction }
          );

          if (exists.length === 0) {
            const rpId = 'rp_' + Math.random().toString(36).substr(2, 11);
            await queryInterface.sequelize.query(
              `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt") 
               VALUES ('rp_' || substr(md5(random()::text), 1, 12), '${role.Id}', '${sparshModuleId}', '${perm.Id}', NOW(), NOW())`,
              { transaction }
            );
          } else {
            // Ensure moduleId is synced in rolePermissions too
            await queryInterface.sequelize.query(
              `UPDATE "rolePermissions" SET "moduleId" = '${sparshModuleId}', "updatedAt" = NOW() WHERE "Id" = '${exists[0].Id}'`,
              { transaction }
            );
          }
        }
      }

      await transaction.commit();
      console.log("SPARSH Granular Permissions Seeded Successfully.");
    } catch (error) {
      if (transaction) await transaction.rollback();
      console.error("Seeder failed:", error);
      throw error;
    }
  },

  async down(queryInterface, Sequelize) {
    const [mod] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appModules" WHERE slug = 'sparsh'`
    );

    if (mod.length > 0) {
      const sparshModuleId = mod[0].Id;
      await queryInterface.sequelize.query(`DELETE FROM "rolePermissions" WHERE "moduleId" = '${sparshModuleId}'`);
      await queryInterface.sequelize.query(`DELETE FROM "appPermissions" WHERE "moduleId" = '${sparshModuleId}'`);
      await queryInterface.sequelize.query(`DELETE FROM "appModules" WHERE "Id" = '${sparshModuleId}'`);
    }
  },
};
