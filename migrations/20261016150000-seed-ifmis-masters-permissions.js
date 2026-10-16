"use strict";

const randomId = (prefix = "") => {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = prefix;
  for (let i = 0; i < 15 - prefix.length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

const MODULE_SLUG = "financial_admin";
const PERMISSIONS = [
  { name: "View IFMIS Masters", slug: "view_ifmis_masters" },
  { name: "Manage IFMIS Masters", slug: "manage_ifmis_masters" },
];

module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const [modules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = :slug LIMIT 1`,
        { replacements: { slug: MODULE_SLUG }, transaction }
      );
      if (modules.length === 0) throw new Error(`Module ${MODULE_SLUG} not found; run the financial admin permission seed first`);
      const moduleId = modules[0].Id;

      for (const perm of PERMISSIONS) {
        const [existing] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "appPermissions" WHERE "moduleId" = :moduleId AND slug = :slug LIMIT 1`,
          { replacements: { moduleId, slug: perm.slug }, transaction }
        );
        if (existing.length > 0) continue;
        await queryInterface.sequelize.query(
          `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
           VALUES (:id, :moduleId, :name, :slug, true, NOW(), NOW())`,
          { replacements: { id: randomId("p_"), moduleId, name: perm.name, slug: perm.slug }, transaction }
        );
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      for (const perm of PERMISSIONS) {
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "permissionId" IN (SELECT "Id" FROM "appPermissions" WHERE slug = :slug)`,
          { replacements: { slug: perm.slug }, transaction }
        );
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE slug = :slug`,
          { replacements: { slug: perm.slug }, transaction }
        );
      }
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
