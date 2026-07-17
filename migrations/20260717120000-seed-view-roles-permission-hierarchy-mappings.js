'use strict';

const { Op } = require('sequelize');
const { appModules, appPermissions, roles, permissionMappings } = require('../models');

/**
 * Seeds permissionMappings for roles-admin / view_roles.
 * scopeType is always "all". Roles with "none" get no rows.
 *
 * Replaces any existing view_roles mappings for these actors so the
 * hierarchy stays exact (including Admin / Ministry Admin / etc.).
 */
const ROLES_ADMIN_MODULE_SLUG = 'roles-admin';
const VIEW_ROLES_PERMISSION_SLUG = 'view_roles';
const SCOPE_ALL = 'all';

const HIERARCHY = [
  {
    actor: 'Admin',
    targets: [
      'Admin',
      'Cubastion Admin',
      'CGO( Central Government Organization)',
      'PMU District Agency',
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU Implementing Agency',
      'Implementing Agency',
      'Line Ministry',
      'PMU Line Ministry',
      'PMU Ministry Agency',
      'Ministry Admin',
      'Ministry Agency',
      'PMU State Agency',
      'State Agency',
      'State Officer',
      'TEST',
    ],
  },
  {
    actor: 'Ministry Admin',
    targets: [
      'CGO( Central Government Organization)',
      'PMU District Agency',
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU Implementing Agency',
      'Implementing Agency',
      'Line Ministry',
      'PMU Line Ministry',
      'PMU Ministry Agency',
      'Ministry Admin',
      'Ministry Agency',
      'PMU State Agency',
      'State Agency',
      'State Officer',
      'TEST',
    ],
  },
  {
    actor: 'Ministry Agency',
    targets: [
      'CGO( Central Government Organization)',
      'PMU District Agency',
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU Implementing Agency',
      'Implementing Agency',
      'Line Ministry',
      'PMU Line Ministry',
      'PMU Ministry Agency',
      'Ministry Admin',
      'Ministry Agency',
      'PMU State Agency',
      'State Agency',
      'State Officer',
      'TEST',
    ],
  },
  {
    actor: 'PMU Ministry Agency',
    targets: [
      'CGO( Central Government Organization)',
      'PMU District Agency',
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU Implementing Agency',
      'Implementing Agency',
      'Line Ministry',
      'PMU Line Ministry',
      'PMU Ministry Agency',
      'PMU State Agency',
      'State Agency',
      'State Officer',
      'TEST',
    ],
  },
  {
    actor: 'State Agency',
    targets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'State Officer',
      'Implementing Agency',
      'PMU District Agency',
      'PMU Implementing Agency',
    ],
  },
  {
    actor: 'District Agency',
    targets: ['Field Officer', 'District Officer'],
  },
  {
    actor: 'Implementing Agency',
    targets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU District Agency',
    ],
  },
  {
    actor: 'District Officer',
    targets: ['Field Officer'],
  },
  {
    actor: 'PMU State Agency',
    targets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'State Officer',
      'Implementing Agency',
      'PMU District Agency',
      'PMU Implementing Agency',
    ],
  },
  {
    actor: 'PMU Implementing Agency',
    targets: [
      'District Agency',
      'District Officer',
      'Field Officer',
      'PMU District Agency',
    ],
  },
  {
    actor: 'PMU District Agency',
    targets: ['Field Officer', 'District Officer'],
  },
  {
    actor: 'State Officer',
    targets: ['District Officer', 'Field Officer'],
  },
];

const collectRoleNames = () => {
  const names = new Set();
  for (const entry of HIERARCHY) {
    names.add(entry.actor);
    entry.targets.forEach((target) => names.add(target));
  }
  return [...names];
};

const buildRoleLookup = (roleRows) => {
  const roleByDisplayName = {};
  for (const role of roleRows) {
    roleByDisplayName[role.name] = role.Id;
    if (role.label) {
      roleByDisplayName[role.label] = role.Id;
    }
  }
  return roleByDisplayName;
};

const resolveContext = async () => {
  const roleAdminModule = await appModules.findOne({
    where: { slug: ROLES_ADMIN_MODULE_SLUG },
    attributes: ['Id'],
  });
  if (!roleAdminModule) {
    return null;
  }

  const permission = await appPermissions.findOne({
    where: { moduleId: roleAdminModule.Id, slug: VIEW_ROLES_PERMISSION_SLUG },
    attributes: ['Id'],
  });
  if (!permission) {
    return null;
  }

  const roleNames = collectRoleNames();
  const roleRows = await roles.findAll({
    where: {
      [Op.or]: [
        { name: { [Op.in]: roleNames } },
        { label: { [Op.in]: roleNames } },
      ],
    },
    attributes: ['Id', 'name', 'label'],
  });

  return {
    permissionId: permission.Id,
    roleByDisplayName: buildRoleLookup(roleRows),
  };
};

module.exports = {
  up: async () => {
    const context = await resolveContext();
    if (!context) {
      throw new Error(
        `Module "${ROLES_ADMIN_MODULE_SLUG}" or permission "${VIEW_ROLES_PERMISSION_SLUG}" not found`
      );
    }
    const { permissionId, roleByDisplayName } = context;

    const actorRoleIds = HIERARCHY.map((entry) => roleByDisplayName[entry.actor]).filter(Boolean);

    if (actorRoleIds.length) {
      await permissionMappings.destroy({
        where: {
          permissionId,
          actorRoleId: { [Op.in]: actorRoleIds },
        },
      });
    }

    const rowsToInsert = [];
    for (const entry of HIERARCHY) {
      const actorRoleId = roleByDisplayName[entry.actor];
      if (!actorRoleId) continue;

      for (const targetName of entry.targets) {
        const targetRoleId = roleByDisplayName[targetName];
        if (!targetRoleId) continue;

        rowsToInsert.push({
          permissionId,
          actorRoleId,
          targetRoleId,
          scopeType: SCOPE_ALL,
        });
      }
    }

    if (rowsToInsert.length) {
      await permissionMappings.bulkCreate(rowsToInsert);
    }
  },

  down: async () => {
    const context = await resolveContext();
    if (!context) return;
    const { permissionId, roleByDisplayName } = context;

    const actorRoleIds = HIERARCHY.map((entry) => roleByDisplayName[entry.actor]).filter(Boolean);
    if (!actorRoleIds.length) return;

    await permissionMappings.destroy({
      where: {
        permissionId,
        actorRoleId: { [Op.in]: actorRoleIds },
      },
    });
  },
};
