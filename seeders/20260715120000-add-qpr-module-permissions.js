"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // 1. Get or Create QPR Module
      const [matchingModules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'qpr' ORDER BY "createdAt" ASC`,
        { transaction }
      );

      let qprModuleId;
      if (matchingModules.length > 0) {
        qprModuleId = matchingModules[0].Id;
        if (matchingModules.length > 1) {
          const extraModuleIds = matchingModules.slice(1).map(m => m.Id);
          await queryInterface.sequelize.query(
            `DELETE FROM "appModules" WHERE "Id" IN (${extraModuleIds.map(id => `'${id}'`).join(',')})`,
            { transaction }
          );
        }
      } else {
        qprModuleId = 'qpr'; 
        await queryInterface.sequelize.query(
          `INSERT INTO "appModules" ("Id", name, slug, icon, "order", "isActive", "createdAt", "updatedAt") 
           VALUES ('${qprModuleId}', 'QPR', 'qpr', 'qpr', 17, true, NOW(), NOW())`,
          { transaction }
        );
      }

      // 2. Define QPR Permissions
      const qprPermissions = [
        { name: "View QPR", slug: "view_qpr" },
        { name: "Create QPR Drop", slug: "create_qpr_drop" },
        { name: "Approve/Reject QPR Drop", slug: "approve_reject_qpr_drop" }
      ];

      const insertedPerms = [];
      for (const p of qprPermissions) {
        const [ex] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "appPermissions" WHERE slug = '${p.slug}'`,
          { transaction }
        );

        let permId;
        if (ex.length > 0) {
          permId = ex[0].Id;
          await queryInterface.sequelize.query(
            `UPDATE "appPermissions" SET "moduleId" = '${qprModuleId}', name = '${p.name}', "isActive" = true, "updatedAt" = NOW() WHERE "Id" = '${permId}'`,
            { transaction }
          );
        } else {
          permId = 'p_' + Math.random().toString(36).substr(2, 10);
          await queryInterface.sequelize.query(
            `INSERT INTO "appPermissions" ("Id", name, slug, "moduleId", "isActive", "createdAt", "updatedAt") 
             VALUES ('${permId}', '${p.name}', '${p.slug}', '${qprModuleId}', true, NOW(), NOW())`,
            { transaction }
          );
        }
        insertedPerms.push({ id: permId, slug: p.slug });
      }

      // 3. Grant all QPR permissions to State Agency, Ministry Agency, and Admins
      const targetRoleLabels = ['Ad', 'SA', 'MA', 'CA', 'Ministry Agency', 'S A', 'M'];
      const [roles] = await queryInterface.sequelize.query(
        `SELECT "Id", label FROM roles WHERE label IN (${targetRoleLabels.map(l => `'${l}'`).join(',')})`,
        { transaction }
      );

      for (const role of roles) {
        // Module access screen record (permissionId: null)
        const [screenAccessExists] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "rolePermissions" WHERE "roleId" = '${role.Id}' AND "moduleId" = '${qprModuleId}' AND "permissionId" IS NULL`,
          { transaction }
        );
        if (screenAccessExists.length === 0) {
          await queryInterface.sequelize.query(
            `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt")
             VALUES ('rp_' || SUBSTRING(MD5(RANDOM()::TEXT), 1, 12), '${role.Id}', '${qprModuleId}', NULL, NOW(), NOW())`,
            { transaction }
          );
        }

        // Add explicit permissions
        for (const perm of insertedPerms) {
          const [exists] = await queryInterface.sequelize.query(
            `SELECT "Id" FROM "rolePermissions" WHERE "roleId" = '${role.Id}' AND "permissionId" = '${perm.id}'`,
            { transaction }
          );

          if (exists.length === 0) {
            await queryInterface.sequelize.query(
              `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt") 
               VALUES ('rp_' || SUBSTRING(MD5(RANDOM()::TEXT), 1, 12), '${role.Id}', '${qprModuleId}', '${perm.id}', NOW(), NOW())`,
              { transaction }
            );
          } else {
            await queryInterface.sequelize.query(
              `UPDATE "rolePermissions" SET "moduleId" = '${qprModuleId}', "updatedAt" = NOW() WHERE "Id" = '${exists[0].Id}'`,
              { transaction }
            );
          }
        }
      }

      await transaction.commit();
      console.log("QPR Module and Permissions Seeded Successfully.");
    } catch (error) {
      if (transaction) await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const [mod] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'qpr'`,
        { transaction }
      );

      if (mod.length > 0) {
        const qprModuleId = mod[0].Id;
        await queryInterface.sequelize.query(`DELETE FROM "rolePermissions" WHERE "moduleId" = '${qprModuleId}'`, { transaction });
        await queryInterface.sequelize.query(`DELETE FROM "appPermissions" WHERE "moduleId" = '${qprModuleId}'`, { transaction });
        await queryInterface.sequelize.query(`DELETE FROM "appModules" WHERE "Id" = '${qprModuleId}'`, { transaction });
      }
      await transaction.commit();
      console.log("QPR Module and Permissions Rolled Back.");
    } catch (error) {
      if (transaction) await transaction.rollback();
      throw error;
    }
  }
};
