"use strict";

const { Op } = require("sequelize");
const {
  sequelize,
  appModules,
  appPermissions,
  rolePermissions,
} = require("../models");

const MODULE_SLUG = "post_sna_uc";

const PERMISSIONS = [
  { name: "View Pre Sparsh", slug: "view_pre_sparsh" },
  { name: "View Pre Sparsh Approval", slug: "view_pre_sparsh_approval" },
  { name: "View UC Report", slug: "view_uc_report" },
];

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      const module = await appModules.findOne({
        where: { slug: MODULE_SLUG },
        transaction,
      });

      if (!module) {
        throw new Error(
          `Module "${MODULE_SLUG}" not found. Run Post SNA UC permissions seed first.`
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
