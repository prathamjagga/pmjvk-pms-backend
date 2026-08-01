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
    name: "Financial Admin State",
    slug: "financial_admin_state",
    icon: "file",
    permissions: [
      { name: "Add CFI Interest Deposit", slug: "add_cfi_interest_deposit" },
      {
        name: "View CFI Interest Deposit State Scoped",
        slug: "view_cfi_interest_deposit_state_scoped",
      },
      {
        name: "Update CFI Interest Deposit",
        slug: "update_cfi_interest_deposit",
      },
      {
        name: "View CFI Interest Deposit For All States",
        slug: "view_cfi_interest_deposit_for_all_states",
      },
      { name: "Add State Release", slug: "add_state_release" },
      {
        name: "View State Release State Scoped",
        slug: "view_state_release_state_scoped",
      },
      { name: "Update State Release", slug: "update_state_release" },
      {
        name: "View State Release For All States",
        slug: "view_state_release_for_all_states",
      },
    ],
  },
  {
    name: "Financial Admin",
    slug: "financial_admin",
    icon: "file",
    permissions: [
      { name: "Add Mother Sanction", slug: "add_mother_sanction" },
      { name: "View Mother Sanction", slug: "view_mother_sanction" },
      { name: "Update Mother Sanction", slug: "update_mother_sanction" },
      { name: "Add CFI Returns", slug: "add_cfi_returns" },
      { name: "View CFI Returns", slug: "view_cfi_returns" },
      { name: "Update CFI Returns", slug: "update_cfi_returns" },
      { name: "Add Interest Remit", slug: "add_interest_remit" },
      { name: "View Interest Remit", slug: "view_interest_remit" },
      { name: "Update Interest Remit", slug: "update_interest_remit" },
      { name: "Add CGO Central Release", slug: "add_cgo_central_release" },
      {
        name: "Update CGO Central Release",
        slug: "update_cgo_central_release",
      },
      { name: "View CGO Central Release", slug: "view_cgo_central_release" },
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

async function ensurePermissions(queryInterface, transaction, moduleId, permissions) {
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
        const moduleId = await ensureModule(queryInterface, transaction, moduleDef);
        await ensurePermissions(
          queryInterface,
          transaction,
          moduleId,
          moduleDef.permissions
        );
      }

      await transaction.commit();
      console.log("Financial Admin modules and permissions seeded.");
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
