"use strict";

const { Op } = require("sequelize");
const {
  appModules,
  appPermissions,
  roles,
  permissionMappings,
} = require("../models");

/**
 * CGO login could not list/manage users — CGO was only a *target* under Admin,
 * never an *actor* in user-management permissionMappings. Mirror the State
 * Agency / State Officer / District Officer hierarchy for CGO roles:
 *
 *   CGO                  → CGO State/District/Field Officer              (same_cgo)
 *   CGO State Officer    → CGO State/District/Field Officer              (same_state_same_cgo)
 *   CGO District Officer → CGO District/Field Officer                    (same_district_same_cgo)
 *
 * Also seeds view_roles so the create-user role dropdown works, and adds the
 * CGO officer roles as Admin targets (and view_roles targets for ministry
 * actors who already see CGO).
 */
const ROLES_ADMIN_MODULE_SLUG = "roles-admin";
const VIEW_ROLES_PERMISSION_SLUG = "view_roles";
const USER_MANAGEMENT_MODULE_SLUG = "user-management";
const USER_MANAGEMENT_PERMISSION_SLUGS = [
  "view_users",
  "create_user",
  "edit_user",
];

const CGO_ROLE = "CGO( Central Government Organization)";
const CGO_STATE_OFFICER = "CGO State Officer";
const CGO_DISTRICT_OFFICER = "CGO District Officer";
const CGO_FIELD_OFFICER = "CGO Field Officer";
const CGO_OFFICER_TARGETS = [
  CGO_STATE_OFFICER,
  CGO_DISTRICT_OFFICER,
  CGO_FIELD_OFFICER,
];

const USER_MANAGEMENT_MAPPINGS = [
  {
    actor: CGO_ROLE,
    targets: CGO_OFFICER_TARGETS,
    scopeType: "same_cgo",
  },
  {
    actor: CGO_STATE_OFFICER,
    targets: [CGO_STATE_OFFICER, CGO_DISTRICT_OFFICER, CGO_FIELD_OFFICER],
    scopeType: "same_state_same_cgo",
  },
  {
    actor: CGO_DISTRICT_OFFICER,
    targets: [CGO_DISTRICT_OFFICER, CGO_FIELD_OFFICER],
    scopeType: "same_district_same_cgo",
  },
  {
    actor: "Admin",
    targets: CGO_OFFICER_TARGETS,
    scopeType: "all",
  },
];

const VIEW_ROLES_MAPPINGS = [
  {
    actor: CGO_ROLE,
    targets: CGO_OFFICER_TARGETS,
  },
  {
    actor: CGO_STATE_OFFICER,
    targets: [CGO_STATE_OFFICER, CGO_DISTRICT_OFFICER, CGO_FIELD_OFFICER],
  },
  {
    actor: CGO_DISTRICT_OFFICER,
    targets: [CGO_DISTRICT_OFFICER, CGO_FIELD_OFFICER],
  },
  {
    actor: "Admin",
    targets: CGO_OFFICER_TARGETS,
  },
  {
    actor: "Ministry Admin",
    targets: CGO_OFFICER_TARGETS,
  },
  {
    actor: "Ministry Agency",
    targets: CGO_OFFICER_TARGETS,
  },
  {
    actor: "PMU Ministry Agency",
    targets: CGO_OFFICER_TARGETS,
  },
];

const collectRoleNames = () => {
  const names = new Set();
  for (const mapping of [...USER_MANAGEMENT_MAPPINGS, ...VIEW_ROLES_MAPPINGS]) {
    names.add(mapping.actor);
    mapping.targets.forEach((target) => names.add(target));
  }
  return [...names];
};

const resolveContext = async () => {
  const rolesAdminModule = await appModules.findOne({
    where: { slug: ROLES_ADMIN_MODULE_SLUG },
    attributes: ["Id"],
  });
  const userManagementModule = await appModules.findOne({
    where: { slug: USER_MANAGEMENT_MODULE_SLUG },
    attributes: ["Id"],
  });
  if (!rolesAdminModule || !userManagementModule) {
    return null;
  }

  const viewRolesPermission = await appPermissions.findOne({
    where: {
      moduleId: rolesAdminModule.Id,
      slug: VIEW_ROLES_PERMISSION_SLUG,
    },
    attributes: ["Id"],
  });
  const userManagementPermissions = await appPermissions.findAll({
    where: {
      moduleId: userManagementModule.Id,
      slug: { [Op.in]: USER_MANAGEMENT_PERMISSION_SLUGS },
    },
    attributes: ["Id", "slug"],
  });
  if (
    !viewRolesPermission ||
    userManagementPermissions.length !== USER_MANAGEMENT_PERMISSION_SLUGS.length
  ) {
    return null;
  }

  const roleRows = await roles.findAll({
    where: { name: { [Op.in]: collectRoleNames() } },
    attributes: ["Id", "name"],
  });
  const roleIdByName = {};
  roleRows.forEach((role) => {
    roleIdByName[role.name] = role.Id;
  });

  return {
    viewRolesPermissionId: viewRolesPermission.Id,
    userManagementPermissionIds: userManagementPermissions.map((p) => p.Id),
    roleIdByName,
  };
};

const ensureMapping = async ({
  permissionId,
  actorRoleId,
  targetRoleId,
  scopeType,
}) => {
  const existing = await permissionMappings.findOne({
    where: { permissionId, actorRoleId, targetRoleId },
  });
  if (existing) {
    if (existing.scopeType !== scopeType) {
      await existing.update({ scopeType });
    }
    return;
  }
  await permissionMappings.create({
    permissionId,
    actorRoleId,
    targetRoleId,
    scopeType,
  });
};

module.exports = {
  up: async () => {
    const context = await resolveContext();
    if (!context) {
      throw new Error(
        "Required roles-admin/view_roles or user-management view_users/create_user/edit_user permissions not found"
      );
    }
    const {
      viewRolesPermissionId,
      userManagementPermissionIds,
      roleIdByName,
    } = context;

    for (const mapping of USER_MANAGEMENT_MAPPINGS) {
      const actorRoleId = roleIdByName[mapping.actor];
      if (!actorRoleId) continue;

      for (const permissionId of userManagementPermissionIds) {
        for (const targetName of mapping.targets) {
          const targetRoleId = roleIdByName[targetName];
          if (!targetRoleId) continue;

          await ensureMapping({
            permissionId,
            actorRoleId,
            targetRoleId,
            scopeType: mapping.scopeType,
          });
        }
      }
    }

    for (const mapping of VIEW_ROLES_MAPPINGS) {
      const actorRoleId = roleIdByName[mapping.actor];
      if (!actorRoleId) continue;

      for (const targetName of mapping.targets) {
        const targetRoleId = roleIdByName[targetName];
        if (!targetRoleId) continue;

        await ensureMapping({
          permissionId: viewRolesPermissionId,
          actorRoleId,
          targetRoleId,
          scopeType: "all",
        });
      }
    }
  },

  down: async () => {
    const context = await resolveContext();
    if (!context) return;
    const {
      viewRolesPermissionId,
      userManagementPermissionIds,
      roleIdByName,
    } = context;

    const destroyForMappings = async (mappings, permissionIds) => {
      for (const mapping of mappings) {
        const actorRoleId = roleIdByName[mapping.actor];
        if (!actorRoleId) continue;

        const targetRoleIds = mapping.targets
          .map((name) => roleIdByName[name])
          .filter(Boolean);
        if (!targetRoleIds.length) continue;

        await permissionMappings.destroy({
          where: {
            permissionId: { [Op.in]: permissionIds },
            actorRoleId,
            targetRoleId: { [Op.in]: targetRoleIds },
          },
        });
      }
    };

    await destroyForMappings(
      USER_MANAGEMENT_MAPPINGS,
      userManagementPermissionIds
    );
    await destroyForMappings(VIEW_ROLES_MAPPINGS, [viewRolesPermissionId]);
  },
};
