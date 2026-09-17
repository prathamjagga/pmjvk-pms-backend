"use strict";

const { genrateUUI } = require("../utils/generateUniqueId");

/**
 * Restores the "L1 Tender Approval" and "L1 Approval / Rejection" navigation
 * modules, their permissions, and role grants for ministry-side roles.
 *
 * These were unintentionally deleted by
 * 20260914122915-remove-obsolete-roles-and-modules.js, which matched them via
 * a stale slug/name list even though they back the live frontend routes
 * /tender/l1-approval and /tender/l1-approval-reject (see
 * pmjvk-pms-frontend/src/context/PermissionsContext.tsx ROUTE_TO_MODULE).
 * Permission slugs here match what that frontend already checks for
 * (PERM.tenderAmountApproval / PERM.tenderApprovalRejection in
 * pmjvk-pms-frontend/src/constants/permissionSlugs.ts), not the older slugs
 * from the original 20260725190000 seeder.
 */

const MODULES = [
  {
    name: "L1 Tender Approval",
    slug: "l1-tender-approval",
    icon: "tender",
    permissions: [
      { name: "View Tender", slug: "view_tender" },
      { name: "Create New Tender", slug: "create_new_tender" },
    ],
  },
  {
    name: "L1 Approval / Rejection",
    slug: "l1-approval-rejection",
    icon: "approval",
    permissions: [{ name: "Tender Approval Screen", slug: "tender_approval_screen" }],
  },
];

const GRANT_ROLE_NAMES = ["Ministry Admin", "Ministry Agency", "Line Ministry"];

async function getNextOrder(queryInterface, transaction) {
  const [rows] = await queryInterface.sequelize.query(
    `SELECT COALESCE(MAX("order"), 0) + 1 AS "nextOrder" FROM "appModules"`,
    { transaction }
  );
  return Number(rows[0]?.nextOrder) || 1;
}

async function ensureModule(queryInterface, transaction, moduleDef) {
  const [existing] = await queryInterface.sequelize.query(
    `SELECT "Id" FROM "appModules" WHERE slug = :slug OR name = :name LIMIT 1`,
    { replacements: { slug: moduleDef.slug, name: moduleDef.name }, transaction }
  );
  if (existing.length > 0) return existing[0].Id;

  const order = await getNextOrder(queryInterface, transaction);
  const id = genrateUUI();
  await queryInterface.sequelize.query(
    `INSERT INTO "appModules" ("Id", name, slug, icon, "order", "isActive", "createdAt", "updatedAt")
     VALUES (:id, :name, :slug, :icon, :order, true, NOW(), NOW())`,
    {
      replacements: {
        id,
        name: moduleDef.name,
        slug: moduleDef.slug,
        icon: moduleDef.icon,
        order,
      },
      transaction,
    }
  );
  return id;
}

async function ensurePermission(queryInterface, transaction, moduleId, perm) {
  const [existing] = await queryInterface.sequelize.query(
    `SELECT "Id" FROM "appPermissions" WHERE slug = :slug LIMIT 1`,
    { replacements: { slug: perm.slug }, transaction }
  );
  if (existing.length > 0) return existing[0].Id;

  const id = genrateUUI();
  await queryInterface.sequelize.query(
    `INSERT INTO "appPermissions" ("Id", "moduleId", name, slug, "isActive", "createdAt", "updatedAt")
     VALUES (:id, :moduleId, :name, :slug, true, NOW(), NOW())`,
    { replacements: { id, moduleId, name: perm.name, slug: perm.slug }, transaction }
  );
  return id;
}

async function ensureRolePermission(queryInterface, transaction, roleId, moduleId, permissionId) {
  const [existing] = await queryInterface.sequelize.query(
    `SELECT "Id" FROM "rolePermissions"
     WHERE "roleId" = :roleId AND "moduleId" = :moduleId AND "permissionId" = :permissionId
     LIMIT 1`,
    { replacements: { roleId, moduleId, permissionId }, transaction }
  );
  if (existing.length > 0) return;

  const id = genrateUUI();
  await queryInterface.sequelize.query(
    `INSERT INTO "rolePermissions" ("Id", "roleId", "moduleId", "permissionId", "createdAt", "updatedAt")
     VALUES (:id, :roleId, :moduleId, :permissionId, NOW(), NOW())`,
    { replacements: { id, roleId, moduleId, permissionId }, transaction }
  );
}

module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const [roleRows] = await queryInterface.sequelize.query(
        `SELECT "Id", name FROM roles WHERE name IN (:names)`,
        { replacements: { names: GRANT_ROLE_NAMES }, transaction }
      );

      for (const moduleDef of MODULES) {
        const moduleId = await ensureModule(queryInterface, transaction, moduleDef);

        for (const perm of moduleDef.permissions) {
          const permissionId = await ensurePermission(queryInterface, transaction, moduleId, perm);

          for (const role of roleRows) {
            await ensureRolePermission(queryInterface, transaction, role.Id, moduleId, permissionId);
          }
        }
      }

      await transaction.commit();
      console.log(
        `Restored modules ${MODULES.map((m) => m.slug).join(", ")} and granted to roles ${roleRows
          .map((r) => r.name)
          .join(", ")}.`
      );
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const slugs = MODULES.map((m) => m.slug);
      const [moduleRows] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "appModules" WHERE slug IN (:slugs)`,
        { replacements: { slugs }, transaction }
      );
      const moduleIds = moduleRows.map((m) => m.Id);
      if (moduleIds.length === 0) {
        await transaction.commit();
        return;
      }

      await queryInterface.sequelize.query(
        `DELETE FROM "rolePermissions" WHERE "moduleId" IN (:moduleIds)`,
        { replacements: { moduleIds }, transaction }
      );
      await queryInterface.sequelize.query(
        `DELETE FROM "appPermissions" WHERE "moduleId" IN (:moduleIds)`,
        { replacements: { moduleIds }, transaction }
      );
      await queryInterface.sequelize.query(
        `DELETE FROM "appModules" WHERE "Id" IN (:moduleIds)`,
        { replacements: { moduleIds }, transaction }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
