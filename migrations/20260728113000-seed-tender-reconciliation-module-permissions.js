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
    name: "Tender Reconciliation",
    slug: "tender_reconciliation",
    icon: "file",
    permissions: [
      { name: "View Tender Reconciliation", slug: "view_tender_reconciliation" },
      {
        name: "Create Tender Reconciliation",
        slug: "create_tender_reconciliation",
      },
      {
        name: "Approve/Reject Tender Reconciliation",
        slug: "approve_reject_tender_reconciliation",
      },
    ],
  },
  {
    name: "Tender Reconciliation Approval Screen",
    slug: "tender_reconciliation_approval_screen",
    icon: "file",
    permissions: [],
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
    `SELECT "Id" FROM "appModules" WHERE slug = '${moduleDef.slug}' LIMIT 1`,
    { transaction }
  );

  if (existingModules.length > 0) {
    return existingModules[0].Id;
  }

  const order = await getNextOrder(queryInterface, transaction);
  const moduleId = randomId("m_");
  await queryInterface.sequelize.query(
    `INSERT INTO "appModules" ("Id", name, slug, icon, "order", "isActive", "createdAt", "updatedAt")
     VALUES ('${moduleId}', '${moduleDef.name}', '${moduleDef.slug}', '${moduleDef.icon}', ${order}, true, NOW(), NOW())`,
    { transaction }
  );
  return moduleId;
}

async function ensurePermissions(queryInterface, transaction, moduleId, permissions) {
  for (const perm of permissions) {
    const [existingPerms] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "appPermissions" WHERE "moduleId" = '${moduleId}' AND slug = '${perm.slug}' LIMIT 1`,
      { transaction }
    );

    if (existingPerms.length > 0) continue;

    const permId = randomId("p_");
    await queryInterface.sequelize.query(
      `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
       VALUES ('${permId}', '${moduleId}', '${perm.name}', '${perm.slug}', true, NOW(), NOW())`,
      { transaction }
    );
  }
}

async function removeModule(queryInterface, transaction, slug) {
  const [existingModules] = await queryInterface.sequelize.query(
    `SELECT "Id" FROM "appModules" WHERE slug = '${slug}' LIMIT 1`,
    { transaction }
  );

  if (existingModules.length === 0) return;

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
      console.log("Tender Reconciliation modules and permissions seeded.");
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
