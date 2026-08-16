"use strict";

const randomId = (prefix = "") => {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = prefix;
  for (let i = 0; i < 15 - prefix.length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

const MODULE_SLUG = "post_sna_uc";

const PERMISSIONS = [
  { name: "View Pre Sparsh", slug: "view_pre_sparsh" },
  { name: "View Pre Sparsh Approval", slug: "view_pre_sparsh_approval" },
  { name: "View UC Report", slug: "view_uc_report" },
];

module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const [modules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = :slug LIMIT 1`,
        { replacements: { slug: MODULE_SLUG }, transaction }
      );

      if (modules.length === 0) {
        throw new Error(
          `Module "${MODULE_SLUG}" not found. Run post SNA UC permissions seed first.`
        );
      }

      const moduleId = modules[0].Id;

      for (const perm of PERMISSIONS) {
        const [existing] = await queryInterface.sequelize.query(
          `SELECT "Id" FROM "appPermissions"
           WHERE "moduleId" = :moduleId AND slug = :slug
           LIMIT 1`,
          {
            replacements: { moduleId, slug: perm.slug },
            transaction,
          }
        );
        if (existing.length > 0) continue;

        await queryInterface.sequelize.query(
          `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
           VALUES (:id, :moduleId, :name, :slug, true, NOW(), NOW())`,
          {
            replacements: {
              id: randomId("p_"),
              moduleId,
              name: perm.name,
              slug: perm.slug,
            },
            transaction,
          }
        );
      }

      await transaction.commit();
      console.log(
        "Added post_sna_uc permissions: view_pre_sparsh, view_pre_sparsh_approval, view_uc_report"
      );
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const [modules] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug = :slug LIMIT 1`,
        { replacements: { slug: MODULE_SLUG }, transaction }
      );
      if (modules.length === 0) {
        await transaction.commit();
        return;
      }

      const moduleId = modules[0].Id;
      const slugs = PERMISSIONS.map((p) => p.slug);

      const [perms] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions"
         WHERE "moduleId" = :moduleId AND slug IN (:slugs)`,
        { replacements: { moduleId, slugs }, transaction }
      );
      const permIds = perms.map((p) => p.Id);

      if (permIds.length > 0) {
        await queryInterface.sequelize.query(
          `DELETE FROM "rolePermissions" WHERE "permissionId" IN (:permIds)`,
          { replacements: { permIds }, transaction }
        );
        await queryInterface.sequelize.query(
          `DELETE FROM "appPermissions" WHERE "Id" IN (:permIds)`,
          { replacements: { permIds }, transaction }
        );
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
