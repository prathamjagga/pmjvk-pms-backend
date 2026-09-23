"use strict";

const { Op } = require("sequelize");
const {
  sequelize,
  appModules,
  appPermissions,
  roles,
  rolePermissions,
} = require("../models");
const { genrateUUI } = require("../utils/generateUniqueId");

const MODULE_SLUG = "officer-assignment";

const PERMISSIONS = [
  {
    name: "View State/CGO filter",
    slug: "view_state_cgo_filter_officer_assignment",
  },
  {
    name: "View District Filter",
    slug: "view_district_filter_officer_assignment",
  },
  {
    name: "View CGO Officer",
    slug: "view_cgo_officer_assignment",
  },
];

/** Same core roles as the original officer-assignment permissions seeder. */
const CORE_ROLE_LABELS = ["Ad", "SA", "MA", "CA", "DA", "IA"];

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      const module = await appModules.findOne({
        where: { slug: MODULE_SLUG },
        transaction,
      });

      if (!module) {
        throw new Error(
          `Module "${MODULE_SLUG}" not found. Run officer-assignment permissions seed first.`
        );
      }

      const permissionIds = [];

      for (const perm of PERMISSIONS) {
        const [permission] = await appPermissions.findOrCreate({
          where: { moduleId: module.Id, slug: perm.slug },
          defaults: {
            Id: genrateUUI(),
            name: perm.name,
            isActive: true,
          },
          transaction,
        });
        permissionIds.push(permission.Id);
      }

      const coreRoles = await roles.findAll({
        where: { label: { [Op.in]: CORE_ROLE_LABELS } },
        attributes: ["Id"],
        transaction,
      });

      for (const role of coreRoles) {
        for (const permissionId of permissionIds) {
          await rolePermissions.findOrCreate({
            where: {
              roleId: role.Id,
              moduleId: module.Id,
              permissionId,
            },
            defaults: {
              Id: genrateUUI(),
            },
            transaction,
          });
        }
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
