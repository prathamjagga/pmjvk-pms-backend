'use strict';

const { Op } = require('sequelize');
const { appModules, appPermissions, roles, permissionMappings } = require('../models');

/**
 * Section and PAO are new sub-roles of Ministry Agency (added for the SPARSH
 * approval chain) but weren't in the view_roles permission-mapping hierarchy,
 * so they never showed up in the "Add New User" role dropdown for the actors
 * who manage Ministry Agency users. Adds them as assignable targets for the
 * same actors who already target "Ministry Agency" (additive only — doesn't
 * touch any other existing mapping).
 */
const ROLES_ADMIN_MODULE_SLUG = 'roles-admin';
const VIEW_ROLES_PERMISSION_SLUG = 'view_roles';
const SCOPE_ALL = 'all';

const ACTOR_NAMES = ['Admin', 'Ministry Admin', 'Ministry Agency', 'PMU Ministry Agency'];
const TARGET_NAMES = ['Section', 'PAO'];

const resolveContext = async () => {
  const roleAdminModule = await appModules.findOne({
    where: { slug: ROLES_ADMIN_MODULE_SLUG },
    attributes: ['Id'],
  });
  if (!roleAdminModule) return null;

  const permission = await appPermissions.findOne({
    where: { moduleId: roleAdminModule.Id, slug: VIEW_ROLES_PERMISSION_SLUG },
    attributes: ['Id'],
  });
  if (!permission) return null;

  const roleRows = await roles.findAll({
    where: { name: { [Op.in]: [...ACTOR_NAMES, ...TARGET_NAMES] } },
    attributes: ['Id', 'name'],
  });
  const roleIdByName = {};
  roleRows.forEach((r) => { roleIdByName[r.name] = r.Id; });

  return { permissionId: permission.Id, roleIdByName };
};

module.exports = {
  up: async () => {
    const context = await resolveContext();
    if (!context) {
      throw new Error(
        `Module "${ROLES_ADMIN_MODULE_SLUG}" or permission "${VIEW_ROLES_PERMISSION_SLUG}" not found`
      );
    }
    const { permissionId, roleIdByName } = context;

    for (const actorName of ACTOR_NAMES) {
      const actorRoleId = roleIdByName[actorName];
      if (!actorRoleId) continue;

      for (const targetName of TARGET_NAMES) {
        const targetRoleId = roleIdByName[targetName];
        if (!targetRoleId) continue;

        const existing = await permissionMappings.findOne({
          where: { permissionId, actorRoleId, targetRoleId },
        });
        if (!existing) {
          await permissionMappings.create({
            permissionId,
            actorRoleId,
            targetRoleId,
            scopeType: SCOPE_ALL,
          });
        }
      }
    }
  },

  down: async () => {
    const context = await resolveContext();
    if (!context) return;
    const { permissionId, roleIdByName } = context;

    const actorRoleIds = ACTOR_NAMES.map((n) => roleIdByName[n]).filter(Boolean);
    const targetRoleIds = TARGET_NAMES.map((n) => roleIdByName[n]).filter(Boolean);
    if (!actorRoleIds.length || !targetRoleIds.length) return;

    await permissionMappings.destroy({
      where: {
        permissionId,
        actorRoleId: { [Op.in]: actorRoleIds },
        targetRoleId: { [Op.in]: targetRoleIds },
      },
    });
  },
};
