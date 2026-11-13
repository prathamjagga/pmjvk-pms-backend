"use strict";

const randomId = (prefix = "") => {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = prefix;
  for (let i = 0; i < 15 - prefix.length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

const MODULES = [
  {
    name: "Inspections",
    slug: "inspections",
    icon: "file",
    permissions: [
      { name: "View NIRDPR Page", slug: "view_nirdpr_page" },
    ],
  },
];

async function getNextOrder(queryInterface, transaction) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT COALESCE(MAX("order"), 0) + 1 AS "nextOrder" FROM "appModules"`,
    { transaction }
  );
  return Number(rows[0].nextOrder) || 1;
}

async function ensureModule(queryInterface, transaction, moduleDef) {
  const [existingModules] = await queryInterface.sequelize.query(
    `SELECT "Id" FROM "appModules" WHERE slug = :slug LIMIT 1`,
    { replacements: { slug: moduleDef.slug }, transaction }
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
        name: moduleDef.name,
        slug: moduleDef.slug,
        icon: moduleDef.icon,
        order,
      },
      transaction,
    }
  );
  return moduleId;
}

async function ensurePermissions(
  queryInterface,
  transaction,
  moduleId,
  permissions
) {
  for (const perm of permissions) {
    const [existingPerms] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appPermissions"
       WHERE "moduleId" = :moduleId AND slug = :slug
       LIMIT 1`,
      {
        replacements: { moduleId, slug: perm.slug },
        transaction,
      }
    );

    if (existingPerms.length > 0) continue;

    const permId = randomId("p_");
    await queryInterface.sequelize.query(
      `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
       VALUES (:id, :moduleId, :name, :slug, true, NOW(), NOW())`,
      {
        replacements: {
          id: permId,
          moduleId,
          name: perm.name,
          slug: perm.slug,
        },
        transaction,
      }
    );
  }
}

async function removeModule(queryInterface, transaction, slug) {
  const [existingModules] = await queryInterface.sequelize.query(
    `SELECT "Id" FROM "appModules" WHERE slug = :slug LIMIT 1`,
    { replacements: { slug }, transaction }
  );

  if (existingModules.length === 0) return;

  const moduleId = existingModules[0].Id;
  await queryInterface.sequelize.query(
    `DELETE FROM "rolePermissions" WHERE "moduleId" = :moduleId`,
    { replacements: { moduleId }, transaction }
  );
  await queryInterface.sequelize.query(
    `DELETE FROM "appPermissions" WHERE "moduleId" = :moduleId`,
    { replacements: { moduleId }, transaction }
  );
  await queryInterface.sequelize.query(
    `DELETE FROM "appModules" WHERE "Id" = :moduleId`,
    { replacements: { moduleId }, transaction }
  );
}

module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      for (const moduleDef of MODULES) {
        const moduleId = await ensureModule(
          queryInterface,
          transaction,
          moduleDef
        );
        await ensurePermissions(
          queryInterface,
          transaction,
          moduleId,
          moduleDef.permissions
        );
      }

      await transaction.commit();
      console.log("Inspections module and View NIRDPR Page permission seeded.");
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      for (const moduleDef of [...MODULES].reverse()) {
        await removeModule(queryInterface, transaction, moduleDef.slug);
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
