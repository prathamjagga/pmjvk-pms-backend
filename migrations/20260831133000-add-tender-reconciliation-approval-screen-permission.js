"use strict";

const randomId = (prefix = "") => {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = prefix;
  for (let i = 0; i < 15 - prefix.length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

const MODULE = {
  name: "Tender Reconciliation Approval Screen",
  slug: "tender_reconciliation_approval_screen",
  icon: "file",
};

const PERMISSION = {
  name: "Tender Reconciliation Approval Screen",
  slug: "tender_reconciliation_approval_screen",
};

async function getNextOrder(queryInterface, transaction) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT COALESCE(MAX("order"), 0) + 1 AS "nextOrder" FROM "appModules"`,
    { transaction }
  );
  return Number(rows[0]?.nextOrder) || 1;
}

async function ensureModule(queryInterface, transaction) {
  const [existingModules] = await queryInterface.sequelize.query(
    `SELECT "Id" FROM "appModules" WHERE slug = :slug OR name = :name LIMIT 1`,
    {
      replacements: { slug: MODULE.slug, name: MODULE.name },
      transaction,
    }
  );

  if (existingModules.length > 0) {
    return existingModules[0].Id;
  }

  const order = await getNextOrder(queryInterface, transaction);
  const moduleId = randomId("m_");
  await queryInterface.sequelize.query(
    `INSERT INTO "appModules" ("Id", name, slug, icon, "order", "isActive", "createdAt", "updatedAt")
     VALUES (:id, :name, :slug, :icon, :order, true, NOW(), NOW())`,
    {
      replacements: {
        id: moduleId,
        name: MODULE.name,
        slug: MODULE.slug,
        icon: MODULE.icon,
        order,
      },
      transaction,
    }
  );
  return moduleId;
}

module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const moduleId = await ensureModule(queryInterface, transaction);

      const [existingPerms] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions"
         WHERE "moduleId" = :moduleId AND slug = :slug
         LIMIT 1`,
        {
          replacements: { moduleId, slug: PERMISSION.slug },
          transaction,
        }
      );

      if (existingPerms.length === 0) {
        const permId = randomId("p_");
        await queryInterface.sequelize.query(
          `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
           VALUES (:id, :moduleId, :name, :slug, true, NOW(), NOW())`,
          {
            replacements: {
              id: permId,
              moduleId,
              name: PERMISSION.name,
              slug: PERMISSION.slug,
            },
            transaction,
          }
        );
      }

      await transaction.commit();
      console.log(
        `Permission "${PERMISSION.slug}" added to module "${MODULE.name}".`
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
        `SELECT "Id" FROM "appModules" WHERE slug = :slug OR name = :name LIMIT 1`,
        {
          replacements: { slug: MODULE.slug, name: MODULE.name },
          transaction,
        }
      );

      if (modules.length === 0) {
        await transaction.commit();
        return;
      }

      const moduleId = modules[0].Id;

      const [perms] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appPermissions"
         WHERE "moduleId" = :moduleId AND slug = :slug`,
        {
          replacements: { moduleId, slug: PERMISSION.slug },
          transaction,
        }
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
      console.log(
        `Permission "${PERMISSION.slug}" removed from module "${MODULE.name}".`
      );
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
