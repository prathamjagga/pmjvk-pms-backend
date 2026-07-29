'use strict';

const { Op } = require('sequelize');
const { appModules, appPermissions, roles, permissionMappings } = require('../models');

/**
 * Creating a "Section"/"PAO" user hit "You do not have permission to perform
 * this action on this user role." — the earlier migration only added Section/
 * PAO to the roles-admin/view_roles hierarchy (so they'd show in the role
 * dropdown), but actually creating/editing a user checks a SEPARATE
 * permissionMappings set under the user-management module
 * (create_user/edit_user). Adds Section/PAO as assignable targets there too,
 * for the full set of actors who can already manage "Ministry Agency" users
 * (Admin, Ministry Admin, Ministry Agency, PMU Ministry Agency, Line
 * Ministry, PMU Line Ministry — mirrors the existing create_user/edit_user
 * mappings targeting "Ministry Agency"). Also extends the roles-admin/
 * view_roles mapping to the same two extra actors (Line Ministry, PMU Line
 * Ministry) that were missing from the first Section/PAO migration, so they
 * can see the roles in the dropdown before assigning them.
 */
const ROLES_ADMIN_MODULE_SLUG = 'roles-admin';
const VIEW_ROLES_PERMISSION_SLUG = 'view_roles';
const USER_MANAGEMENT_MODULE_SLUG = 'user-management';
const USER_MANAGEMENT_PERMISSION_SLUGS = ['create_user', 'edit_user'];
const SCOPE_ALL = 'all';

const ACTOR_NAMES = [
  'Admin',
  'Ministry Admin',
  'Ministry Agency',
  'PMU Ministry Agency',
  'Line Ministry',
  'PMU Line Ministry',
];
const TARGET_NAMES = ['Section', 'PAO'];

const resolvePermissionIds = async () => {
  const rolesAdminModule = await appModules.findOne({
    where: { slug: ROLES_ADMIN_MODULE_SLUG },
    attributes: ['Id'],
  });
  const userManagementModule = await appModules.findOne({
    where: { slug: USER_MANAGEMENT_MODULE_SLUG },
    attributes: ['Id'],
  });
  if (!rolesAdminModule || !userManagementModule) return null;

  const viewRolesPermission = await appPermissions.findOne({
    where: { moduleId: rolesAdminModule.Id, slug: VIEW_ROLES_PERMISSION_SLUG },
    attributes: ['Id'],
  });
  const userManagementPermissions = await appPermissions.findAll({
    where: { moduleId: userManagementModule.Id, slug: { [Op.in]: USER_MANAGEMENT_PERMISSION_SLUGS } },
    attributes: ['Id', 'slug'],
  });
  if (!viewRolesPermission || userManagementPermissions.length !== USER_MANAGEMENT_PERMISSION_SLUGS.length) {
    return null;
  }

  return {
    permissionIds: [viewRolesPermission.Id, ...userManagementPermissions.map((p) => p.Id)],
  };
};

const resolveRoleIds = async () => {
  const roleRows = await roles.findAll({
    where: { name: { [Op.in]: [...ACTOR_NAMES, ...TARGET_NAMES] } },
    attributes: ['Id', 'name'],
  });
  const roleIdByName = {};
  roleRows.forEach((r) => { roleIdByName[r.name] = r.Id; });
  return roleIdByName;
};

module.exports = {
  up: async () => {
    const permissionContext = await resolvePermissionIds();
    if (!permissionContext) {
      throw new Error('Required roles-admin/view_roles or user-management create_user/edit_user permissions not found');
    }
    const roleIdByName = await resolveRoleIds();

    for (const actorName of ACTOR_NAMES) {
      const actorRoleId = roleIdByName[actorName];
      if (!actorRoleId) continue;

      for (const permissionId of permissionContext.permissionIds) {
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
    }
  },

  down: async () => {
    const permissionContext = await resolvePermissionIds();
    if (!permissionContext) return;
    const roleIdByName = await resolveRoleIds();

    const actorRoleIds = ACTOR_NAMES.map((n) => roleIdByName[n]).filter(Boolean);
    const targetRoleIds = TARGET_NAMES.map((n) => roleIdByName[n]).filter(Boolean);
    if (!actorRoleIds.length || !targetRoleIds.length) return;

    await permissionMappings.destroy({
      where: {
        permissionId: { [Op.in]: permissionContext.permissionIds },
        actorRoleId: { [Op.in]: actorRoleIds },
        targetRoleId: { [Op.in]: targetRoleIds },
      },
    });
  },
};
