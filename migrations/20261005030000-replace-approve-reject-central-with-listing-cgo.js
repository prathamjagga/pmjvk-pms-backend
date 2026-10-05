"use strict";

const { Op } = require("sequelize");
const {
  sequelize,
  appModules,
  appPermissions,
  rolePermissions,
} = require("../models");
const { genrateUUI } = require("../utils/generateUniqueId");

const MODULE_SLUG = "financial_admin";

const PERMISSION_TO_REMOVE = {
  name: "Approve Reject Central",
  slug: "approve_reject_central",
};

const PERMISSION_TO_ADD = {
  name: "Listing CGO",
  slug: "listing:cgo",
};

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      const module = await appModules.findOne({
        where: { slug: MODULE_SLUG },
        transaction,
      });

      if (!module) {
        throw new Error(
          `Module "${MODULE_SLUG}" not found. Run financial admin permissions seed first.`
        );
      }

      const toRemove = await appPermissions.findAll({
        where: {
          moduleId: module.Id,
          [Op.or]: [
            { name: PERMISSION_TO_REMOVE.name },
            { slug: PERMISSION_TO_REMOVE.slug },
          ],
        },
        attributes: ["Id"],
        transaction,
      });
      const removeIds = toRemove.map((permission) => permission.Id);

      if (removeIds.length) {
        await rolePermissions.destroy({
          where: { permissionId: { [Op.in]: removeIds } },
          transaction,
        });
        await appPermissions.destroy({
          where: { Id: { [Op.in]: removeIds } },
          transaction,
        });
      }

      const [permission] = await appPermissions.findOrCreate({
        where: { moduleId: module.Id, slug: PERMISSION_TO_ADD.slug },
        defaults: {
          Id: genrateUUI(),
          name: PERMISSION_TO_ADD.name,
          isActive: true,
        },
        transaction,
      });

      if (permission.name !== PERMISSION_TO_ADD.name) {
        await permission.update({ name: PERMISSION_TO_ADD.name }, { transaction });
      }
    });
  },

  async down() {
    await sequelize.transaction(async (transaction) => {
      const module = await appModules.findOne({
        where: { slug: MODULE_SLUG },
        transaction,
      });
      if (!module) return;

      const added = await appPermissions.findAll({
        where: { moduleId: module.Id, slug: PERMISSION_TO_ADD.slug },
        attributes: ["Id"],
        transaction,
      });
      const addedIds = added.map((permission) => permission.Id);

      if (addedIds.length) {
        await rolePermissions.destroy({
          where: { permissionId: { [Op.in]: addedIds } },
          transaction,
        });
        await appPermissions.destroy({
          where: { Id: { [Op.in]: addedIds } },
          transaction,
        });
      }

      await appPermissions.findOrCreate({
        where: { moduleId: module.Id, slug: PERMISSION_TO_REMOVE.slug },
        defaults: {
          Id: genrateUUI(),
          name: PERMISSION_TO_REMOVE.name,
          isActive: true,
        },
        transaction,
      });
    });
  },
};
