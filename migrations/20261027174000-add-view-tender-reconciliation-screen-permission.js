"use strict";

const { Op } = require("sequelize");
const {
  sequelize,
  appModules,
  appPermissions,
  rolePermissions,
} = require("../models");

const MODULE_SLUG = "tender_reconciliation";
const MODULE_NAME = "Tender Reconciliation";

const PERMISSIONS = [
  {
    name: "View Tender Reconciliation Screen",
    slug: "view_tender_reconciliation_screen",
  },
];

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      let module = await appModules.findOne({
        where: { slug: MODULE_SLUG },
        transaction,
      });

      if (!module) {
        const maxOrder = await appModules.max("order", { transaction });
        module = await appModules.create(
          {
            name: MODULE_NAME,
            slug: MODULE_SLUG,
            icon: "file",
            order: Number(maxOrder || 0) + 1,
            isActive: true,
          },
          { transaction }
        );
      }

      await Promise.all(
        PERMISSIONS.map((perm) =>
          appPermissions.findOrCreate({
            where: { moduleId: module.Id, slug: perm.slug },
            defaults: {
              name: perm.name,
              isActive: true,
            },
            transaction,
          })
        )
      );
    });
  },

  async down() {
    await sequelize.transaction(async (transaction) => {
      const module = await appModules.findOne({
        where: { slug: MODULE_SLUG },
        transaction,
      });
      if (!module) return;

      const slugs = PERMISSIONS.map((p) => p.slug);
      const permissions = await appPermissions.findAll({
        where: { moduleId: module.Id, slug: { [Op.in]: slugs } },
        attributes: ["Id"],
        transaction,
      });
      const permissionIds = permissions.map((p) => p.Id);
      if (!permissionIds.length) return;

      await rolePermissions.destroy({
        where: { permissionId: { [Op.in]: permissionIds } },
        transaction,
      });
      await appPermissions.destroy({
        where: { Id: { [Op.in]: permissionIds } },
        transaction,
      });
    });
  },
};
