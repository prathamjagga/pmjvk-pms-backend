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
 * Add SPARSH permission: View Financial Transaction
 * and grant it (with screen access) to ALL roles by default.
 */
const SPARSH_MODULE_SLUG = "sparsh";
const PERMISSION = {
  name: "View Financial Transaction",
  slug: "view_financial_transaction",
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

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      let sparshModule = await appModules.findOne({
        where: { slug: SPARSH_MODULE_SLUG },
        transaction,
      });

      if (!sparshModule) {
        sparshModule = await appModules.create(
          {
            name: "SPARSH",
            slug: SPARSH_MODULE_SLUG,
            icon: "sparsh",
            order: 7,
            isActive: true,
          },
          { transaction }
        );
      }

      let permission = await appPermissions.findOne({
        where: { slug: PERMISSION.slug },
        transaction,
      });

      if (permission) {
        await permission.update(
          {
            moduleId: sparshModule.Id,
            name: PERMISSION.name,
            isActive: true,
          },
          { transaction }
        );
      } else {
        permission = await appPermissions.create(
          {
            moduleId: sparshModule.Id,
            name: PERMISSION.name,
            slug: PERMISSION.slug,
            isActive: true,
          },
          { transaction }
        );
      }

      const allRoles = await roles.findAll({
        attributes: ["Id"],
        transaction,
      });

      for (const role of allRoles) {
        await ensureRolePermission(
          {
            roleId: role.Id,
            moduleId: sparshModule.Id,
            permissionId: null,
          },
          transaction
        );
        await ensureRolePermission(
          {
            roleId: role.Id,
            moduleId: sparshModule.Id,
            permissionId: permission.Id,
          },
          transaction
        );
      }

      console.log(
        `SPARSH permission "${PERMISSION.name}" (${PERMISSION.slug}) ensured and granted to ALL ${allRoles.length} role(s).`
      );
    });
  },

  async down() {
    await sequelize.transaction(async (transaction) => {
      const permission = await appPermissions.findOne({
        where: { slug: PERMISSION.slug },
        transaction,
      });
      if (!permission) return;

      await rolePermissions.destroy({
        where: { permissionId: permission.Id },
        transaction,
      });
      await permission.destroy({ transaction });
    });
  },
};
