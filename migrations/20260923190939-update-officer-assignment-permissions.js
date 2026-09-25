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

/** Final Officer Assignment permissions (additions beyond the original seeder). */
const PERMISSIONS_TO_ENSURE = [
  {
    name: "View State filter",
    slug: "view_state_filter_officer_assignment",
  },
  {
    name: "View CGO filter",
    slug: "view_cgo_filter_officer_assignment",
  },
  {
    name: "View District Filter",
    slug: "view_district_filter_officer_assignment",
  },
  {
    name: "View CGO Officer",
    slug: "view_cgo_officer_assignment",
  },
  {
    name: "Assign Field Officer",
    slug: "assign_field_officer",
  },
  {
    name: "Create Field Officer",
    slug: "create_field_officer",
  },
  {
    name: "View officers",
    slug: "view_officers",
  },
];

/** Obsolete permissions to remove (by name and/or slug). */
const PERMISSIONS_TO_REMOVE = [
  {
    name: "View State/CGO filter",
    slug: "view_state_cgo_filter_officer_assignment",
  },
  {
    name: "Assign all District Officer",
    slug: "assign_all_district_officer",
  },
  {
    name: "Assign all State Officer",
    slug: "assign_all_state_officer",
  },
];

const SLUG_RENAMES = [
  {
    from: "assign_bulk_field_officer",
    to: "assign_field_officer",
    name: "Assign Field Officer",
  },
  {
    from: "create_field_officer_s",
    to: "create_field_officer",
    name: "Create Field Officer",
  },
  {
    from: "view_officers_",
    to: "view_officers",
    name: "View officers",
  },
];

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

      // 1. Remove obsolete permissions
      const removeNames = PERMISSIONS_TO_REMOVE.map((p) => p.name);
      const removeSlugs = PERMISSIONS_TO_REMOVE.map((p) => p.slug);

      const toRemove = await appPermissions.findAll({
        where: {
          moduleId: module.Id,
          [Op.or]: [
            { name: { [Op.in]: removeNames } },
            { slug: { [Op.in]: removeSlugs } },
          ],
        },
        attributes: ["Id"],
        transaction,
      });
      const removeIds = toRemove.map((p) => p.Id);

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

      // 2. Rename legacy slugs if they still exist
      for (const { from, to, name } of SLUG_RENAMES) {
        const existing = await appPermissions.findOne({
          where: { moduleId: module.Id, slug: from },
          transaction,
        });
        if (!existing) continue;

        const conflict = await appPermissions.findOne({
          where: {
            slug: to,
            Id: { [Op.ne]: existing.Id },
          },
          transaction,
        });
        if (conflict) {
          // Prefer the correctly-slugged row; drop the legacy slug + its role links
          await rolePermissions.destroy({
            where: { permissionId: existing.Id },
            transaction,
          });
          await existing.destroy({ transaction });
        } else {
          await existing.update({ slug: to, name }, { transaction });
        }
      }

      // 3. Ensure final permissions exist
      const permissionIds = [];
      for (const perm of PERMISSIONS_TO_ENSURE) {
        const [permission] = await appPermissions.findOrCreate({
          where: { moduleId: module.Id, slug: perm.slug },
          defaults: {
            Id: genrateUUI(),
            name: perm.name,
            isActive: true,
          },
          transaction,
        });
        if (permission.name !== perm.name) {
          await permission.update({ name: perm.name }, { transaction });
        }
        permissionIds.push(permission.Id);
      }

      // 4. Grant to core roles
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

      const slugs = PERMISSIONS_TO_ENSURE.map((p) => p.slug);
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
