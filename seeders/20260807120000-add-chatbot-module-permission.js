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
 * Add ChatBot module + View ChatBot Icon permission.
 * Grants screen access + permission to ALL roles by default.
 */
const MODULE = {
  name: "ChatBot",
  slug: "chatbot",
  icon: "chatbot",
  order: 25,
};

const PERMISSION = {
  name: "View ChatBot Icon",
  slug: "view_chatbot_icon",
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
      let moduleRow = await appModules.findOne({
        where: { slug: MODULE.slug },
        transaction,
      });

      if (moduleRow) {
        await moduleRow.update(
          {
            name: MODULE.name,
            icon: MODULE.icon,
            order: MODULE.order,
            isActive: true,
          },
          { transaction }
        );
      } else {
        moduleRow = await appModules.create(
          {
            name: MODULE.name,
            slug: MODULE.slug,
            icon: MODULE.icon,
            order: MODULE.order,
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
            moduleId: moduleRow.Id,
            name: PERMISSION.name,
            isActive: true,
          },
          { transaction }
        );
      } else {
        permission = await appPermissions.create(
          {
            moduleId: moduleRow.Id,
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
            moduleId: moduleRow.Id,
            permissionId: null,
          },
          transaction
        );
        await ensureRolePermission(
          {
            roleId: role.Id,
            moduleId: moduleRow.Id,
            permissionId: permission.Id,
          },
          transaction
        );
      }

      console.log(
        `ChatBot module + "${PERMISSION.name}" (${PERMISSION.slug}) ensured and granted to ALL ${allRoles.length} role(s).`
      );
    });
  },

  async down() {
    await sequelize.transaction(async (transaction) => {
      const moduleRow = await appModules.findOne({
        where: { slug: MODULE.slug },
        transaction,
      });
      if (!moduleRow) return;

      await rolePermissions.destroy({
        where: { moduleId: moduleRow.Id },
        transaction,
      });
      await appPermissions.destroy({
        where: { moduleId: moduleRow.Id },
        transaction,
      });
      await moduleRow.destroy({ transaction });
    });
  },
};
