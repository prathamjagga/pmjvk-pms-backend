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
 * Single seeder for navigation modules:
 * - Rename PMJVK Dashboard → Old PMJVK
 * - Ensure new modules + View permissions
 * - Ensure QPR Management
 * - Apply sidebar order
 * - Grant screen + view access to core roles
 */
const SIDEBAR_ORDER = [
  { slug: "dashboard", order: 1 },
  { slug: "nigrani-dashboard", order: 2 },
  { slug: "old-pmjvk", order: 3 },
  { slug: "old-nigrani", order: 4 },
  { slug: "proposals", order: 5 },
  { slug: "all-projects", order: 6 },
  { slug: "sparsh", order: 7 },
  { slug: "state-analytics", order: 8 },
  { slug: "project-onboarding", order: 9 },
  { slug: "sanctioned-projects", order: 10 },
  { slug: "monitoring-evaluation", order: 11 },
  { slug: "qpr", order: 12 },
  { slug: "drop-module", order: 13 },
  { slug: "assign-project", order: 14 },
  { slug: "reports", order: 15 },
  { slug: "uc_reconciliation", order: 16 },
  { slug: "user-management", order: 17 },
  { slug: "officer-assignment", order: 18 },
  { slug: "roles-admin", order: 19 },
  { slug: "settings", order: 20 },
  { slug: "l1-tender-approval", order: 21 },
  { slug: "l1-approval-rejection", order: 22 },
  { slug: "vouchers", order: 23 },
  { slug: "announcements", order: 24 },
];

const NAVIGATION_MODULES = [
  {
    name: "All Project",
    slug: "all-projects",
    icon: "projects",
    order: 6,
    permission: { name: "View Projects", slug: "view_all_projects" },
  },
  {
    name: "Old Nigrani",
    slug: "old-nigrani",
    icon: "nigrani",
    order: 4,
    permission: { name: "View Old Nigrani", slug: "view_old_nigrani" },
  },
  {
    name: "Drop Module",
    slug: "drop-module",
    icon: "drop",
    order: 13,
    permission: { name: "View Drop Module", slug: "view_drop_module" },
  },
  {
    name: "Assign Project",
    slug: "assign-project",
    icon: "assign",
    order: 14,
    permission: { name: "View Assign Project", slug: "view_assign_project" },
  },
  {
    name: "UC Reconciliation",
    slug: "uc_reconciliation",
    icon: "file",
    order: 16,
    permission: { name: "View UC Reconciliation", slug: "view_uc_reconciliation" },
  },
  {
    name: "L1 Tender Approval",
    slug: "l1-tender-approval",
    icon: "tender",
    order: 21,
    permission: { name: "View L1 Tender Approval", slug: "view_l1_tender_approval" },
  },
  {
    name: "L1 Approval / Rejection",
    slug: "l1-approval-rejection",
    icon: "approval",
    order: 22,
    permission: {
      name: "View L1 Approval / Rejection",
      slug: "view_l1_approval_rejection",
    },
  },
  {
    name: "QPR Management",
    slug: "qpr",
    icon: "qpr",
    order: 12,
    permission: { name: "View QPR", slug: "view_qpr" },
  },
];

const CORE_ROLE_LABELS = ["Ad", "SA", "MA", "CA", "DA", "IA", "Ministry Agency", "S A", "M"];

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

const renamePmjvkDashboardToOldPmjvk = async (transaction) => {
  const byNewSlug = await appModules.findOne({
    where: { slug: "old-pmjvk" },
    transaction,
  });
  const byOldSlug = await appModules.findOne({
    where: { slug: "pmjvk-dashboard" },
    transaction,
  });

  let moduleRow;
  if (byNewSlug) {
    moduleRow = byNewSlug;
    await moduleRow.update(
      {
        name: "Old PMJVK",
        icon: "old-pmjvk",
        order: 3,
        isActive: true,
      },
      { transaction }
    );

    if (byOldSlug && byOldSlug.Id !== moduleRow.Id) {
      await rolePermissions.update(
        { moduleId: moduleRow.Id },
        { where: { moduleId: byOldSlug.Id }, transaction }
      );
      await appPermissions.update(
        { moduleId: moduleRow.Id },
        { where: { moduleId: byOldSlug.Id }, transaction }
      );
      await byOldSlug.destroy({ transaction });
    }
  } else if (byOldSlug) {
    moduleRow = byOldSlug;
    await moduleRow.update(
      {
        name: "Old PMJVK",
        slug: "old-pmjvk",
        icon: "old-pmjvk",
        order: 3,
        isActive: true,
      },
      { transaction }
    );
  } else {
    moduleRow = await appModules.create(
      {
        name: "Old PMJVK",
        slug: "old-pmjvk",
        icon: "old-pmjvk",
        order: 3,
        isActive: true,
      },
      { transaction }
    );
  }

  const byNewPerm = await appPermissions.findOne({
    where: { slug: "view_old_pmjvk" },
    transaction,
  });
  const byOldPerm = await appPermissions.findOne({
    where: { slug: "view_pmjvk_dashboard" },
    transaction,
  });

  let permissionRow;
  if (byNewPerm) {
    permissionRow = byNewPerm;
    await permissionRow.update(
      {
        moduleId: moduleRow.Id,
        name: "View Old PMJVK",
        isActive: true,
      },
      { transaction }
    );

    if (byOldPerm && byOldPerm.Id !== permissionRow.Id) {
      await rolePermissions.update(
        { permissionId: permissionRow.Id, moduleId: moduleRow.Id },
        { where: { permissionId: byOldPerm.Id }, transaction }
      );
      await byOldPerm.destroy({ transaction });
    }
  } else if (byOldPerm) {
    permissionRow = byOldPerm;
    await permissionRow.update(
      {
        moduleId: moduleRow.Id,
        name: "View Old PMJVK",
        slug: "view_old_pmjvk",
        isActive: true,
      },
      { transaction }
    );
  } else {
    permissionRow = await ensurePermission(
      moduleRow.Id,
      { name: "View Old PMJVK", slug: "view_old_pmjvk" },
      transaction
    );
  }

  return { moduleRow, permissionRow };
};

const applySidebarOrder = async (transaction) => {
  for (const item of SIDEBAR_ORDER) {
    await appModules.update(
      { order: item.order },
      { where: { slug: item.slug }, transaction }
    );
  }
};

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      const ensured = [];

      const oldPmjvk = await renamePmjvkDashboardToOldPmjvk(transaction);
      ensured.push({
        moduleId: oldPmjvk.moduleRow.Id,
        permissionId: oldPmjvk.permissionRow.Id,
      });

      for (const mod of NAVIGATION_MODULES) {
        const moduleRow = await ensureModule(mod, transaction);
        const permissionRow = await ensurePermission(
          moduleRow.Id,
          mod.permission,
          transaction
        );
        ensured.push({
          moduleId: moduleRow.Id,
          permissionId: permissionRow.Id,
        });
      }

      await applySidebarOrder(transaction);

      const coreRoles = await roles.findAll({
        where: { label: { [Op.in]: CORE_ROLE_LABELS } },
        attributes: ["Id"],
        transaction,
      });

      for (const role of coreRoles) {
        for (const item of ensured) {
          await ensureRolePermission(
            {
              roleId: role.Id,
              moduleId: item.moduleId,
              permissionId: null,
            },
            transaction
          );
          await ensureRolePermission(
            {
              roleId: role.Id,
              moduleId: item.moduleId,
              permissionId: item.permissionId,
            },
            transaction
          );
        }
      }

      console.log(
        `Navigation modules seeded (ORM). Modules: old-pmjvk + ${NAVIGATION_MODULES.map((m) => m.slug).join(", ")}. Granted to ${coreRoles.length} role(s).`
      );
    });
  },

  async down() {
    await sequelize.transaction(async (transaction) => {
      const removableSlugs = NAVIGATION_MODULES.map((m) => m.slug).filter(
        (slug) => slug !== "uc_reconciliation" && slug !== "qpr"
      );

      const modulesToRemove = await appModules.findAll({
        where: { slug: { [Op.in]: removableSlugs } },
        attributes: ["Id"],
        transaction,
      });
      const moduleIds = modulesToRemove.map((m) => m.Id);

      if (moduleIds.length > 0) {
        await rolePermissions.destroy({
          where: { moduleId: { [Op.in]: moduleIds } },
          transaction,
        });
        await appPermissions.destroy({
          where: { moduleId: { [Op.in]: moduleIds } },
          transaction,
        });
        await appModules.destroy({
          where: { Id: { [Op.in]: moduleIds } },
          transaction,
        });
      }

      const oldPmjvk = await appModules.findOne({
        where: { slug: "old-pmjvk" },
        transaction,
      });
      if (oldPmjvk) {
        await oldPmjvk.update(
          {
            name: "PMJVK Dashboard",
            slug: "pmjvk-dashboard",
            icon: "pmjvk-dashboard",
          },
          { transaction }
        );
        await appPermissions.update(
          {
            name: "View PMJVK Dashboard",
            slug: "view_pmjvk_dashboard",
          },
          {
            where: { moduleId: oldPmjvk.Id, slug: "view_old_pmjvk" },
            transaction,
          }
        );
      }
    });
  },
};
