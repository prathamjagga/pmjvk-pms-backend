"use strict";

const { Op } = require("sequelize");
const {
  sequelize,
  appModules,
  appPermissions,
  rolePermissions,
} = require("../models");

/**
 * Main Dashboard (dashboard) → Insights
 * Old PMJVK Dashboard (pmjvk-dashboard) → State filters
 */
const MODULE_PERMISSIONS = [
  {
    moduleSlug: "dashboard",
    permissions: [{ name: "Insights", slug: "insights" }],
  },
  {
    moduleSlug: "pmjvk-dashboard",
    permissions: [
      { name: "State filters", slug: "view_state_filter_pmjvk_dashboard" },
    ],
  },
];

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      for (const { moduleSlug, permissions } of MODULE_PERMISSIONS) {
        const module = await appModules.findOne({
          where: { slug: moduleSlug },
          transaction,
        });

        if (!module) {
          throw new Error(
            `Module "${moduleSlug}" not found. Run permission system seed first.`
          );
        }

        await Promise.all(
          permissions.map((perm) =>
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
      }
    });
  },

  async down() {
    await sequelize.transaction(async (transaction) => {
      for (const { moduleSlug, permissions } of MODULE_PERMISSIONS) {
        const module = await appModules.findOne({
          where: { slug: moduleSlug },
          transaction,
        });
        if (!module) continue;

        const slugs = permissions.map((p) => p.slug);
        const existing = await appPermissions.findAll({
          where: { moduleId: module.Id, slug: { [Op.in]: slugs } },
          attributes: ["Id"],
          transaction,
        });
        const permissionIds = existing.map((p) => p.Id);
        if (!permissionIds.length) continue;

        await rolePermissions.destroy({
          where: { permissionId: { [Op.in]: permissionIds } },
          transaction,
        });
        await appPermissions.destroy({
          where: { Id: { [Op.in]: permissionIds } },
          transaction,
        });
      }
    });
  },
};
