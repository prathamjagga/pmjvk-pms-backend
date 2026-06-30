"use strict";

const randomId = (prefix = "") => {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = prefix;
  for (let i = 0; i < 15 - prefix.length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      // 1. Insert or get "uc_reconciliation" module
      const [existingModules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'uc_reconciliation' LIMIT 1`,
        { transaction }
      );

      let moduleId;
      if (existingModules.length > 0) {
        moduleId = existingModules[0].Id;
      } else {
        moduleId = randomId("m_");
        await queryInterface.sequelize.query(
          `INSERT INTO "appModules" ("Id", name, slug, icon, "order", "isActive", "createdAt", "updatedAt")
           VALUES ('${moduleId}', 'UC Reconciliation', 'uc_reconciliation', 'file', 15, true, NOW(), NOW())`,
          { transaction }
        );
      }

      // 2. Clear existing permissions to keep it idempotent
      const [existingPerms] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions" WHERE "moduleId" = '${moduleId}'`,
        { transaction }
      );
      const existingPermIds = existingPerms.map(p => p.Id);

      if (existingPermIds.length > 0) {
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "permissionId" IN (${existingPermIds.map(id => `'${id}'`).join(',')})`,
          { transaction }
        );
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE "Id" IN (${existingPermIds.map(id => `'${id}'`).join(',')})`,
          { transaction }
        );
      }

      // 3. Define and Insert permissions
      const newPerms = [
        { name: "Create UC Reconciliation", slug: "create_uc_reconciliation" },
        { name: "View UC Reconciliation", slug: "view_uc_reconciliation" }
      ];

      const insertedPerms = [];
      for (const p of newPerms) {
        const id = randomId("p_");
        await queryInterface.sequelize.query(
          `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
           VALUES ('${id}', '${moduleId}', '${p.name}', '${p.slug}', true, NOW(), NOW())`,
          { transaction }
        );
        insertedPerms.push({ id, ...p });
      }

      // 4. Grant permissions to ALL roles
      const [roles] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM roles`,
        { transaction }
      );

      for (const role of roles) {
        // Module access screen record (permissionId: null)
        const [screenAccessExists] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "rolePermissions" WHERE "roleId" = '${role.Id}' AND "moduleId" = '${moduleId}' AND "permissionId" IS NULL`,
          { transaction }
        );
        if (screenAccessExists.length === 0) {
          await queryInterface.sequelize.query(
            `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt")
             VALUES ('rp_' || SUBSTRING(MD5(RANDOM()::TEXT), 1, 12), '${role.Id}', '${moduleId}', NULL, NOW(), NOW())`,
            { transaction }
          );
        }

        // Add explicit permissions
        for (const perm of insertedPerms) {
          await queryInterface.sequelize.query(
            `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt")
             VALUES ('rp_' || SUBSTRING(MD5(RANDOM()::TEXT), 1, 12), '${role.Id}', '${moduleId}', '${perm.id}', NOW(), NOW())`,
            { transaction }
          );
        }
      }

      await transaction.commit();
      console.log("UC Reconciliation module and permissions seeded successfully.");
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const [existingModules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = 'uc_reconciliation' LIMIT 1`,
        { transaction }
      );

      if (existingModules.length > 0) {
        const moduleId = existingModules[0].Id;
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "moduleId" = '${moduleId}'`,
          { transaction }
        );
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE "moduleId" = '${moduleId}'`,
          { transaction }
        );
        await queryInterface.sequelize.query(
          `DELETE FROM "appModules" WHERE "Id" = '${moduleId}'`,
          { transaction }
        );
      }

      await transaction.commit();
      console.log("UC Reconciliation permissions rolled back successfully.");
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
};
