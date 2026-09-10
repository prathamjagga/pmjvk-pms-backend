"use strict";

const { Op } = require("sequelize");
const {
  sequelize,
  appModules,
  appPermissions,
  rolePermissions,
  roles,
} = require("../models");

/**
 * 1. Add "View To Be Dropped" permission to Drop Module
 * 2. Add Audit Trail module + "View Audit Trail" permission
 * 3. Add Voucher Batches module + "View Voucher Batches" permission
 * Grants screen access + permissions to ALL roles by default.
 */

const DROP_MODULE_SLUG = "drop-module";
const DROP_PERMISSION = {
  name: "View To Be Dropped",
  slug: "view_to_be_dropped",
};

const NEW_MODULES = [
  {
    name: "Audit Trail",
    slug: "audit-trail",
    icon: "audit",
    order: 26,
    permission: { name: "View Audit Trail", slug: "view_audit_trail" },
  },
  {
    name: "Voucher Batches",
    slug: "voucher-batches",
    icon: "vouchers",
    order: 27,
    permission: { name: "View Voucher Batches", slug: "view_voucher_batches" },
  },
];

const ensureModule = async (mod, transaction) => {
  let moduleRow = await appModules.findOne({
    where: { slug: mod.slug },
    transaction,
  });

  if (moduleRow) {
    await moduleRow.update(
      {
        name: mod.name,
        icon: mod.icon,
        order: mod.order,
        isActive: true,
      },
      { transaction }
    );
    return moduleRow;
  }

  return appModules.create(
    {
      name: mod.name,
      slug: mod.slug,
      icon: mod.icon,
      order: mod.order,
      isActive: true,
    },
    { transaction }
  );
};

const ensurePermission = async (moduleId, permission, transaction) => {
  let permissionRow = await appPermissions.findOne({
    where: { slug: permission.slug },
    transaction,
  });

  if (permissionRow) {
    await permissionRow.update(
      {
        moduleId,
        name: permission.name,
        isActive: true,
      },
      { transaction }
    );
    return permissionRow;
  }

  return appPermissions.create(
    {
      moduleId,
      name: permission.name,
      slug: permission.slug,
      isActive: true,
    },
    { transaction }
  );
};

const ensureRolePermission = async ({ roleId, moduleId, permissionId }, transaction) => {
  const where = {
    roleId,
    moduleId,
    permissionId: permissionId == null ? { [Op.is]: null } : permissionId,
  };

  const existing = await rolePermissions.findOne({ where, transaction });
  if (existing) return existing;

  return rolePermissions.create(
    {
      roleId,
      moduleId,
      permissionId: permissionId == null ? null : permissionId,
    },
    { transaction }
  );
};

const grantToAllRoles = async (moduleId, permissionIds, transaction) => {
  const allRoles = await roles.findAll({
    attributes: ["Id"],
    transaction,
  });

  for (const role of allRoles) {
    await ensureRolePermission(
      { roleId: role.Id, moduleId, permissionId: null },
      transaction
    );
    for (const permissionId of permissionIds) {
      await ensureRolePermission(
        { roleId: role.Id, moduleId, permissionId },
        transaction
      );
    }
  }

  return allRoles.length;
};

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      const dropModule = await appModules.findOne({
        where: { slug: DROP_MODULE_SLUG },
        transaction,
      });

      if (!dropModule) {
        throw new Error(
          `Module "${DROP_MODULE_SLUG}" not found. Run navigation modules seed first.`
        );
      }

      const dropPermission = await ensurePermission(
        dropModule.Id,
        DROP_PERMISSION,
        transaction
      );

      const roleCount = await grantToAllRoles(
        dropModule.Id,
        [dropPermission.Id],
        transaction
      );

      console.log(
        `Drop Module: "${DROP_PERMISSION.name}" (${DROP_PERMISSION.slug}) ensured and granted to ALL ${roleCount} role(s).`
      );

      for (const mod of NEW_MODULES) {
        const moduleRow = await ensureModule(mod, transaction);
        const permissionRow = await ensurePermission(
          moduleRow.Id,
          mod.permission,
          transaction
        );

        const granted = await grantToAllRoles(
          moduleRow.Id,
          [permissionRow.Id],
          transaction
        );

        console.log(
          `Module "${mod.name}" (${mod.slug}) + "${mod.permission.name}" (${mod.permission.slug}) ensured and granted to ALL ${granted} role(s).`
        );
      }
    });
  },

  async down() {
    await sequelize.transaction(async (transaction) => {
      const dropPermission = await appPermissions.findOne({
        where: { slug: DROP_PERMISSION.slug },
        transaction,
      });

      if (dropPermission) {
        await rolePermissions.destroy({
          where: { permissionId: dropPermission.Id },
          transaction,
        });
        await dropPermission.destroy({ transaction });
      }

      for (const mod of NEW_MODULES) {
        const moduleRow = await appModules.findOne({
          where: { slug: mod.slug },
          transaction,
        });
        if (!moduleRow) continue;

        await rolePermissions.destroy({
          where: { moduleId: moduleRow.Id },
          transaction,
        });
        await appPermissions.destroy({
          where: { moduleId: moduleRow.Id },
          transaction,
        });
        await moduleRow.destroy({ transaction });
      }
    });
  },
};
