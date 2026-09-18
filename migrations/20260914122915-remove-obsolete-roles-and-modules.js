"use strict";

const { Op } = require("sequelize");
const {
  sequelize,
  roles,
  users,
  rolePermissions,
  permissionMappings,
  appModules,
  appPermissions,
} = require("../models");

/**
 * Remove obsolete test/PMU roles (+ user/permission mappings) and unused
 * navigation modules (+ their permissions / rolePermissions / permissionMappings).
 */
const ROLE_NAMES = [
  "TEST",
  "PMU Ministry Agency",
  "PMU State Agency",
  "tester",
  "Test Site",
  "PMU Line Ministry",
  "PMU District Agency",
  "3456",
  "tester1",
  "PMU Implementing Agency",
];

const MODULE_SLUGS = [
  "l1-tender-approval",
  "l1-approval-rejection",
  "settings",
  "announcements",
  "monitoring-evaluation",
  "sanctioned-projects",
  "project-onboarding",
  "state-analytics",
];

const MODULE_NAMES = [
  "L1 Tender Approval",
  "L1 Approval / Rejection",
  "Settings",
  "Announcements",
  "Monitoring & Evaluation",
  "Sanctioned Projects",
  "Project Onboarding",
  "State Analytics",
];

const removeRoles = async (transaction) => {
  const roleRows = await roles.findAll({
    where: { name: { [Op.in]: ROLE_NAMES } },
    attributes: ["Id", "name"],
    transaction,
  });
  const roleIds = roleRows.map((r) => r.Id);
  if (roleIds.length === 0) {
    console.log("Removed roles (0): (none found)");
    return;
  }

  await permissionMappings.destroy({
    where: {
      [Op.or]: [
        { actorRoleId: { [Op.in]: roleIds } },
        { targetRoleId: { [Op.in]: roleIds } },
      ],
    },
    transaction,
  });

  await rolePermissions.destroy({
    where: { roleId: { [Op.in]: roleIds } },
    transaction,
  });

  // Clear user→role FK so roles can be deleted; keep user rows.
  await users.update(
    { roleId: null },
    { where: { roleId: { [Op.in]: roleIds } }, transaction }
  );

  await roles.destroy({
    where: { Id: { [Op.in]: roleIds } },
    transaction,
  });

  console.log(
    `Removed roles (${roleRows.length}): ${roleRows.map((r) => r.name).join(", ")}`
  );
};

const removeModules = async (transaction) => {
  const moduleRows = await appModules.findAll({
    where: {
      [Op.or]: [
        { slug: { [Op.in]: MODULE_SLUGS } },
        { name: { [Op.in]: MODULE_NAMES } },
      ],
    },
    attributes: ["Id", "slug", "name"],
    transaction,
  });
  const moduleIds = moduleRows.map((m) => m.Id);
  if (moduleIds.length === 0) {
    console.log("Removed modules (0): (none found)");
    return;
  }

  const permissionRows = await appPermissions.findAll({
    where: { moduleId: { [Op.in]: moduleIds } },
    attributes: ["Id"],
    transaction,
  });
  const permissionIds = permissionRows.map((p) => p.Id);

  if (permissionIds.length > 0) {
    await permissionMappings.destroy({
      where: { permissionId: { [Op.in]: permissionIds } },
      transaction,
    });
  }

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

  console.log(
    `Removed modules (${moduleRows.length}): ${moduleRows
      .map((m) => m.slug || m.name)
      .join(", ")}`
  );
};

module.exports = {
  async up() {
    await sequelize.transaction(async (transaction) => {
      await removeRoles(transaction);
      await removeModules(transaction);
    });
  },

  async down() {
    // Irreversible data cleanup — roles/modules would need to be re-seeded.
    console.log(
      "down() is a no-op for 20260914122915-remove-obsolete-roles-and-modules (irreversible)."
    );
  },
};
