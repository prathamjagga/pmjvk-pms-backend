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
        if (matchingModules.length > 1) {
          const extraModuleIds = matchingModules.slice(1).map(m => m.Id);
          await queryInterface.sequelize.query(
            `DELETE FROM "appModules" WHERE "Id" IN (${extraModuleIds.map(id => `'${id}'`).join(',')})`,
            { transaction }
          );
        }
      } else {
        sparshModuleId = 'sparsh'; 
        await queryInterface.sequelize.query(
          `INSERT INTO "appModules" ("Id", name, slug, icon, "order", "isActive", "createdAt", "updatedAt") 
           VALUES ('${sparshModuleId}', 'SPARSH', 'sparsh', 'sparsh', 15, true, NOW(), NOW())`,
          { transaction }
        );
      }

      // 2. Define Granular Permissions with Requested Names
      const sparshPermissions = [
        { name: "view payment file section", slug: "view_payment_file_section" },
        { name: "view summary section", slug: "view_summary_section" },
        { name: "View Bill Management", slug: "view_bill_management_list" },
        { name: "SPARSH Dashboard", slug: "sparsh_dashboard" },
        { name: "SPARSH Upload", slug: "sparsh_upload" },
        { name: "SPARSH Download Excel", slug: "sparsh_download_excel" },
        { name: "SPARSH Link Project", slug: "sparsh_link_project" },
        { name: "SPARSH Approve/Reject", slug: "sparsh_approve_reject" }
      ];

      for (const p of sparshPermissions) {
        const [ex] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "appPermissions" WHERE slug = '${p.slug}'`,
          { transaction }
        );

        if (ex.length > 0) {
          const permId = ex[0].Id;
          await queryInterface.sequelize.query(
            `UPDATE "appPermissions" SET "moduleId" = '${sparshModuleId}', name = '${p.name}', "isActive" = true, "updatedAt" = NOW() WHERE "Id" = '${permId}'`,
            { transaction }
          );
        } else {
          const newPermId = 'p_' + Math.random().toString(36).substr(2, 10);
          await queryInterface.sequelize.query(
            `INSERT INTO "appPermissions" ("Id", name, slug, "moduleId", "isActive", "createdAt", "updatedAt") 
             VALUES ('${newPermId}', '${p.name}', '${p.slug}', '${sparshModuleId}', true, NOW(), NOW())`,
            { transaction }
          );
        }
      }

      // 3. Grant all permissions to core roles
      const coreRoleLabels = ['Ad', 'SA', 'MA', 'CA', 'DA', 'IA'];
      const [roles] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM roles WHERE label IN (${coreRoleLabels.map(l => `'${l}'`).join(',')})`,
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
            await queryInterface.sequelize.query(
              `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt") 
               VALUES ('rp_' || substr(md5(random()::text), 1, 12), '${role.Id}', '${sparshModuleId}', '${perm.Id}', NOW(), NOW())`,
              { transaction }
            );
          } else {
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
      throw error;
    }
  },

  async down(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const [mod] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'sparsh'`,
        { transaction }
      );

      if (mod.length > 0) {
        const sparshModuleId = mod[0].Id;
        // 1. Delete Role Permissions
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "moduleId" = '${sparshModuleId}'`,
          { transaction }
        );
        // 2. Delete Permissions
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE "moduleId" = '${sparshModuleId}'`,
          { transaction }
        );
        // 3. Delete Module
        await queryInterface.sequelize.query(
          `DELETE FROM "appModules" WHERE "Id" = '${sparshModuleId}'`,
          { transaction }
        );
      }
      await transaction.commit();
      console.log("SPARSH Module and Permissions Cleaned Up Successfully.");
    } catch (error) {
      if (transaction) await transaction.rollback();
      throw error;
    }
  }
};
