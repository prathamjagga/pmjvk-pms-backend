"use strict";

const {
  sequelize,
  appModules,
  appPermissions,
  rolePermissions,
  roles,
} = require("../models");

/**
 * Adds two new roles for the SPARSH ministry-approval chain restructure:
 * - Section: forwards a ministry-validated bill to PAO (no approve/reject power).
 * - PAO (Pay & Accounts Officer): final approve/reject, closes the bill.
 * Grants them the same SPARSH permissions already used by State/Ministry roles —
 * dashboard, bill management list, and approve/reject — the backend differentiates
 * behavior by the bill's current stage, not by permission granularity.
 */
const SPARSH_MODULE_SLUG = "sparsh";
const NEW_ROLES = [
  {
    name: "Section",
    label: "Section",
    description: "Sub-role of Ministry Agency — handles the Section-forward stage of the SPARSH bill approval chain (Ministry validates, Section forwards, PAO gives final approval). In practice the same Ministry Agency login performs this stage; a dedicated Section login can also act if one is ever used.",
  },
  {
    name: "PAO",
    label: "PAO",
    description: "Sub-role of Ministry Agency — handles the final Approve/Reject stage (Pay & Accounts Officer) of the SPARSH bill approval chain. In practice the same Ministry Agency login performs this stage; a dedicated PAO login can also act if one is ever used.",
  },
];
const PERMISSION_SLUGS = [
  "sparsh_dashboard",
  "view_bill_management_list",
  "sparsh_approve_reject",
];

const ensureRolePermission = async ({ roleId, moduleId, permissionId }, transaction) => {
  const { Op } = require("sequelize");
  const where = {
    roleId,
    moduleId,
    permissionId: permissionId == null ? { [Op.is]: null } : permissionId,
  };
  const existing = await rolePermissions.findOne({ where, transaction });
  if (existing) return existing;
  return rolePermissions.create(
    { roleId, moduleId, permissionId: permissionId == null ? null : permissionId },
    { transaction }
  );
};

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      const sparshModule = await appModules.findOne({
        where: { slug: SPARSH_MODULE_SLUG },
        transaction,
      });
      if (!sparshModule) {
        throw new Error("SPARSH module not found — run the sparsh module/permission seeders first.");
      }

      const permissions = await appPermissions.findAll({
        where: { slug: PERMISSION_SLUGS },
        transaction,
      });
      if (permissions.length !== PERMISSION_SLUGS.length) {
        const found = permissions.map((p) => p.slug);
        const missing = PERMISSION_SLUGS.filter((s) => !found.includes(s));
        throw new Error(`Missing SPARSH permission(s): ${missing.join(", ")}`);
      }

      for (const roleDef of NEW_ROLES) {
        let role = await roles.findOne({ where: { name: roleDef.name }, transaction });
        if (!role) {
          role = await roles.create(roleDef, { transaction });
        } else if (!role.description) {
          await role.update({ description: roleDef.description }, { transaction });
        }

        // Module-level screen access (permissionId: null), same convention as the
        // "View Financial Transaction" seeder.
        await ensureRolePermission(
          { roleId: role.Id, moduleId: sparshModule.Id, permissionId: null },
          transaction
        );

        for (const permission of permissions) {
          await ensureRolePermission(
            { roleId: role.Id, moduleId: sparshModule.Id, permissionId: permission.Id },
            transaction
          );
        }

        console.log(`Role "${roleDef.name}" ensured with SPARSH access (${PERMISSION_SLUGS.join(", ")}).`);
      }
    });
  },

  async down() {
    await sequelize.transaction(async (transaction) => {
      for (const roleDef of NEW_ROLES) {
        const role = await roles.findOne({ where: { name: roleDef.name }, transaction });
        if (!role) continue;
        await rolePermissions.destroy({ where: { roleId: role.Id }, transaction });
        await role.destroy({ transaction });
      }
    });
  },
};
