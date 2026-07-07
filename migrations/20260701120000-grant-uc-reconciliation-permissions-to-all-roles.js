"use strict";

const randomId = (prefix = "") => {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = prefix;
  for (let i = 0; i < 15 - prefix.length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

const PERMISSIONS = [
  { name: "Create UC Reconciliation", slug: "create_uc_reconciliation" },
  { name: "View UC Reconciliation", slug: "view_uc_reconciliation" },
];

async function ensureRolePermission(queryInterface, transaction, { roleId, moduleId, permissionId }) {
  const permissionClause =
    permissionId == null ? `"permissionId" IS NULL` : `"permissionId" = '${permissionId}'`;

  const [existing] = await queryInterface.sequelize.query(
    `SELECT "Id" FROM "rolePermissions"
     WHERE "roleId" = '${roleId}' AND "moduleId" = '${moduleId}' AND ${permissionClause}
     LIMIT 1`,
    { transaction }
  );

  if (existing.length > 0) return;

  await queryInterface.sequelize.query(
    `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt")
     VALUES ('rp_' || SUBSTRING(MD5(RANDOM()::TEXT), 1, 12), '${roleId}', '${moduleId}', ${
       permissionId == null ? "NULL" : `'${permissionId}'`
     }, NOW(), NOW())`,
    { transaction }
  );
}

module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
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

      const permissionIds = [];
      for (const perm of PERMISSIONS) {
        const [existingPerms] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "appPermissions" WHERE "moduleId" = '${moduleId}' AND slug = '${perm.slug}' LIMIT 1`,
          { transaction }
        );

        if (existingPerms.length > 0) {
          permissionIds.push(existingPerms[0].Id);
          continue;
        }

        const permId = randomId("p_");
        await queryInterface.sequelize.query(
          `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
           VALUES ('${permId}', '${moduleId}', '${perm.name}', '${perm.slug}', true, NOW(), NOW())`,
          { transaction }
        );
        permissionIds.push(permId);
      }

      const [roles] = await queryInterface.sequelize.query(`SELECT "Id" FROM roles`, { transaction });

      for (const role of roles) {
        await ensureRolePermission(queryInterface, transaction, {
          roleId: role.Id,
          moduleId,
          permissionId: null,
        });

        for (const permissionId of permissionIds) {
          await ensureRolePermission(queryInterface, transaction, {
            roleId: role.Id,
            moduleId,
            permissionId,
          });
        }
      }

      await transaction.commit();
      console.log("UC Reconciliation permissions granted to all roles.");
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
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
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
