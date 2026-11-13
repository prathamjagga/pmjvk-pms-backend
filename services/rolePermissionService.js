"use strict";

const { appModules, appPermissions, rolePermissions, roles, users, permissionMappings, sequelize } = require("../models");
const { Op } = require("sequelize");
const utils = require("../utils/generateUniqueId");
const userService = require("./userService");

const PERMISSION_MAPPING_SCOPE_TYPES = [
    "all",
    "same_state",
    "same_district",
    "same_cgo",
    "same_state_same_cgo",
    "same_district_same_cgo",
];
const OFFICER_ROLE_NAMES = userService.OFFICER_ROLE_NAMES;

const ROLES_ADMIN_MODULE_SLUG = "roles-admin";
const VIEW_ROLES_PERMISSION_SLUG = "view_roles";
const ADMIN_ROLE_NAME = "Admin";

const makeForbiddenError = (message) => {
    const err = new Error(message);
    err.statusCode = 403;
    return err;
};

/**
 * Target role Ids from permissionMappings for view_roles.
 * Admin bypasses DB mappings and gets every role dynamically.
 * Returns null for Admin (= all roles); [] for no access.
 */
const getViewRolesTargetRoleIds = async (actorRoleId, actorRoleName) => {
    if (!actorRoleId) {
        return [];
    }

    if (actorRoleName === ADMIN_ROLE_NAME) {
        return null;
    }

    const module = await appModules.findOne({
        where: { slug: ROLES_ADMIN_MODULE_SLUG, isActive: true },
        attributes: ["Id"],
    });
    if (!module) {
        return [];
    }

    const permission = await appPermissions.findOne({
        where: {
            slug: VIEW_ROLES_PERMISSION_SLUG,
            moduleId: module.Id,
            isActive: true,
        },
        attributes: ["Id"],
    });
    if (!permission) {
        return [];
    }

    const mappings = await permissionMappings.findAll({
        where: {
            actorRoleId,
            permissionId: permission.Id,
        },
        attributes: ["targetRoleId"],
    });

    return [...new Set(mappings.map((mapping) => mapping.targetRoleId))];
};

/**
 * Hierarchy guard for editing a role's permissions.
 * Admin may edit any role (including self); others follow view_roles mappings.
 */
const assertCanEditRolePermissions = async (actorId, targetRoleId) => {
    if (!actorId || !targetRoleId) {
        throw makeForbiddenError("You do not have permission to perform this action.");
    }

    const actor = await users.findByPk(actorId, { attributes: ["roleId"] });
    if (!actor?.roleId) {
        throw makeForbiddenError("You do not have permission to perform this action.");
    }

    const actorRole = await roles.findByPk(actor.roleId, { attributes: ["name"] });
    if (!actorRole) {
        throw makeForbiddenError("You do not have permission to perform this action.");
    }

    if (actorRole.name === ADMIN_ROLE_NAME) {
        return;
    }

    if (actor.roleId === targetRoleId) {
        throw makeForbiddenError("You are not allowed to edit permissions of your own role.");
    }

    const assignableRoleIds = await getViewRolesTargetRoleIds(actor.roleId, actorRole.name);
    if (!assignableRoleIds || !assignableRoleIds.includes(targetRoleId)) {
        throw makeForbiddenError(
            "You do not have permission to edit permissions for this role."
        );
    }
};

/**
 * Get the master configuration of all modules and their available permissions.
 */
const getPermissionsConfig = async () => {
    return await appModules.findAll({
        where: { isActive: true },
        include: [
            {
                model: appPermissions,
                as: "permissions",
                where: { isActive: true },
                required: false,
            },
        ],
        order: [["order", "ASC"]],
    });
};

/**
 * Get the full matrix for a specific role (UI-optimized).
 * Returns Role Info + User Count + All Modules/Permissions with isAssigned flag.
 */
const getRoleFullMatrix = async (roleId) => {
    const role = await roles.findByPk(roleId);
    if (!role) throw new Error("Role not found");

    const userCount = await users.count({ where: { roleId } });
    const config = await getPermissionsConfig();
    const assignments = await rolePermissions.findAll({ where: { roleId } });

    const matrix = config.map(mod => {
        const modJson = mod.toJSON();
        const modAssignments = assignments.filter(a => a.moduleId === mod.Id);

        // Screen Access: True if there is at least one entry for this module
        const hasScreenAccess = modAssignments.length > 0;

        return {
            ...modJson,
            hasScreenAccess,
            permissions: (modJson.permissions || []).map(p => ({
                ...p,
                isAssigned: modAssignments.some(a => a.permissionId === p.Id)
            }))
        };
    });

    return {
        role: {
            Id: role.Id,
            name: role.name,
            label: role.label,
            description: role.description,
            userCount
        },
        matrix
    };
};

/**
 * Get permissions assigned to a specific role.
 */
const getRolePermissions = async (roleId) => {
    return await rolePermissions.findAll({
        where: { roleId },
    });
};

/**
 * Update permissions for a specific role (Bulk update).
 */
const updateRolePermissions = async (roleId, data, actorId) => {
    if (!roleId || roleId.toString().trim() === "") {
        throw new Error("Invalid roleId provided");
    }

    const transaction = await sequelize.transaction();

    try {
        const role = await roles.findByPk(roleId, {
            transaction,
            lock: transaction.LOCK.UPDATE,
        });
        if (!role) {
            throw new Error(`Role not found for roleId: ${roleId}`);
        }
        await assertCanEditRolePermissions(actorId, roleId);

        const targetPermissions = [];
        const resolvedModuleIds = new Set();
        const modulesBeingUpdated = [];

        for (const item of data) {
            let mod = await appModules.findByPk(item.moduleId, {
                transaction,
            });
            if (!mod) {
                mod = await appModules.findOne({
                    where: {
                        [Op.or]: [
                            { slug: item.moduleId },
                            { name: item.moduleId },
                        ],
                    },
                    transaction,
                });
            }
            if (!mod) {
                throw new Error(`Module ID ${item.moduleId} not found in database`);
            }

            const actualModuleId = mod.Id;
            resolvedModuleIds.add(actualModuleId);

            const moduleSummary = {
                module: mod.name,
                moduleId: mod.Id,
                permissions: [],
            };

            if (item.screenAccess) {
                if (item.permissionIds && item.permissionIds.length > 0) {
                    for (const permId of item.permissionIds) {
                        let perm = await appPermissions.findOne({
                            where: {
                                moduleId: actualModuleId,
                                [Op.or]: [
                                    { Id: permId },
                                    { slug: permId },
                                    { name: permId },
                                ],
                            },
                            transaction,
                        });

                        if (!perm) {
                            throw new Error(`Permission ID ${permId} not found or doesn't belong to module ${mod.name}`);
                        }

                        targetPermissions.push({
                            roleId,
                            moduleId: actualModuleId,
                            permissionId: perm.Id,
                        });
                        moduleSummary.permissions.push(perm.name);
                    }
                } else {
                    targetPermissions.push({
                        roleId,
                        moduleId: actualModuleId,
                        permissionId: null,
                    });
                }
                modulesBeingUpdated.push(moduleSummary);
            }
        }

        const finalModuleIdsArray = Array.from(resolvedModuleIds);

        const existingPermissions = await rolePermissions.findAll({
            where: {
                roleId,
                moduleId: finalModuleIdsArray,
            },
            transaction,
        });

        const toAdd = [];
        const toRemoveIds = [];

        for (const target of targetPermissions) {
            const alreadyExists = existingPermissions.find(exist =>
                exist.moduleId === target.moduleId &&
                exist.permissionId === target.permissionId
            );

            if (!alreadyExists) {
                toAdd.push({
                    Id: utils.genrateUUI(),
                    roleId: target.roleId,
                    moduleId: target.moduleId,
                    permissionId: target.permissionId,
                });
            }
        }

        for (const exist of existingPermissions) {
            const stillShouldExist = targetPermissions.find(target =>
                target.moduleId === exist.moduleId &&
                target.permissionId === exist.permissionId
            );

            if (!stillShouldExist) {
                toRemoveIds.push(exist.Id);
            }
        }

        if (toRemoveIds.length > 0) {
            await rolePermissions.destroy({
                where: { Id: toRemoveIds },
                transaction,
            });
        }

        if (toAdd.length > 0) {
            await rolePermissions.bulkCreate(toAdd, { transaction });
        }

        await transaction.commit();

        return {
            message: "Role permissions updated successfully",
            recordCount: targetPermissions.length,
            changes: {
                added: toAdd.length,
                removed: toRemoveIds.length,
                unchanged: targetPermissions.length - toAdd.length,
            },
            updatedPermissions: modulesBeingUpdated,
        };
    } catch (error) {
        await transaction.rollback();
        throw error;
    }
};

/**
 * Create a new application module dynamically.
 */
const createModule = async (data) => {
    return await appModules.create({
        name: data.name,
        slug: data.slug,
        icon: data.icon,
        order: data.order || 0,
        isActive: data.isActive !== undefined ? data.isActive : true,
    });
};

/**
 * Create a new application permission/action dynamically.
 */
const createPermission = async (data) => {
    const module = await appModules.findByPk(data.moduleId);
    if (!module) {
        throw new Error("Module not found");
    }

    return await appPermissions.create({
        moduleId: data.moduleId,
        name: data.name,
        slug: data.slug,
        isActive: data.isActive !== undefined ? data.isActive : true,
    });
};

/**
 * Get roles the actor can edit permissions for (view_roles hierarchy).
 * Admin gets every role dynamically. Optional officer filter.
 */
const getAllRoles = async (actorId, { officer } = {}) => {
    if (!actorId) {
        return [];
    }

    const actor = await users.findByPk(actorId, { attributes: ["roleId"] });
    if (!actor?.roleId) {
        return [];
    }

    const actorRole = await roles.findByPk(actor.roleId, { attributes: ["name"] });
    if (!actorRole) {
        return [];
    }

    const assignableRoleIds = await getViewRolesTargetRoleIds(actor.roleId, actorRole.name);

    const where = assignableRoleIds === null
        ? {}
        : assignableRoleIds.length
            ? { Id: { [Op.in]: assignableRoleIds } }
            : null;

    if (where === null) {
        return [];
    }

    const roleList = await roles.findAll({ where, order: [["label", "ASC"]] });

    const officerFilter = userService.parseOfficerFilter(officer);
    if (officerFilter === undefined) {
        return roleList;
    }

    return roleList.filter((role) =>
        officerFilter
            ? OFFICER_ROLE_NAMES.includes(role.name)
            : !OFFICER_ROLE_NAMES.includes(role.name)
    );
};

/**
 * Get all application modules.
 */
const getAllModules = async () => {
    return await appModules.findAll({
        order: [["order", "ASC"]],
    });
};

/**
 * Get all permissions or filtered by specific module.
 */
const getPermissionsByModule = async (moduleId) => {
    const where = moduleId ? { moduleId } : {};
    return await appPermissions.findAll({
        where,
        order: [["name", "ASC"]],
    });
};

/**
 * Update an existing role.
 */
const updateRole = async (roleId, data) => {
    const role = await roles.findByPk(roleId);
    if (!role) {
        throw new Error("Role not found");
    }

    if (role.isDefault) {
        throw makeForbiddenError("Default roles can't be edited");
    }

    return await role.update({
        name: data.name || role.name,
        label: data.label || data.name || role.label || role.name,
        description: data.description !== undefined ? data.description : role.description,
    });
};

const deleteRole = async (roleId) => {
    const role = await roles.findByPk(roleId);
    if (!role) {
        throw new Error("Role not found");
    }
    await rolePermissions.destroy({ where: { roleId } });
    await role.destroy();
    return { message: "Role deleted successfully" };
};

const updateModule = async (moduleId, data) => {
    const module = await appModules.findByPk(moduleId);
    if (!module) {
        throw new Error("Module not found");
    }
    return await module.update({
        name: data.name || module.name,
        slug: data.slug || module.slug,
        icon: data.icon || module.icon,
        order: data.order !== undefined ? data.order : module.order,
        isActive: data.isActive !== undefined ? data.isActive : module.isActive,
    });
};

const deleteModule = async (moduleId) => {
    const module = await appModules.findByPk(moduleId);
    if (!module) {
        throw new Error("Module not found");
    }
    await rolePermissions.destroy({ where: { moduleId } });
    await appPermissions.destroy({ where: { moduleId } });
    await module.destroy();
    return { message: "Module deleted successfully" };
};

const deletePermission = async (permissionId) => {
    const permission = await appPermissions.findByPk(permissionId);
    if (!permission) {
        throw new Error("Permission not found");
    }
    await rolePermissions.destroy({ where: { permissionId } });
    await permission.destroy();
    return { message: "Permission deleted successfully" };
};

/**
 * Update an existing permission.
 */
const updatePermission = async (permissionId, data) => {
    const permission = await appPermissions.findByPk(permissionId);
    if (!permission) {
        throw new Error("Permission not found");
    }

    return await permission.update({
        moduleId: data.moduleId || permission.moduleId,
        name: data.name || permission.name,
        slug: data.slug || permission.slug,
        isActive: data.isActive !== undefined ? data.isActive : permission.isActive,
    });
};

/**
 * Get consolidated permissions for a specific user.
 * Used by the frontend to filter UI elements (sidebar, buttons).
 */
const getUserPermissions = async (userId) => {
    const user = await users.findByPk(userId);
    if (!user || !user.roleId) {
        return { role: null, permissions: [] };
    }

    const roleData = await roles.findByPk(user.roleId);

    // Fetch all assignments for this role
    const assignments = await rolePermissions.findAll({
        where: { roleId: user.roleId },
        include: [
            { model: appModules, as: "module", where: { isActive: true } },
            { model: appPermissions, as: "permission", where: { isActive: true }, required: false }
        ]
    });

    // Group by module
    const moduleMap = new Map();

    for (const a of assignments) {
        if (!a.module) continue;

        if (!moduleMap.has(a.moduleId)) {
            moduleMap.set(a.moduleId, {
                moduleName: a.module.name,
                moduleSlug: a.module.slug,
                moduleIcon: a.module.icon,
                permissions: []
            });
        }

        if (a.permission) {
            moduleMap.get(a.moduleId).permissions.push({
                name: a.permission.name,
                slug: a.permission.slug
            });
        }
    }

    return {
        role: {
            Id: roleData.Id,
            name: roleData.name,
            label: roleData.label
        },
        permissions: Array.from(moduleMap.values())
    };
};

/**
 * Check whether a user has a specific permission.
 *
 * Permission is resolved through:
 *
 * users.roleId
 *     ↓
 * rolePermissions.roleId
 *     ↓
 * rolePermissions.permissionId
 *     ↓
 * appPermissions.slug
 *
 * No role name is hard-coded here.
 */
const hasPermission = async (
    userId,
    permissionSlug
) => {

    if (!userId || !permissionSlug) {
        return false;
    }

    const user = await users.findByPk(
        userId,
        {
            attributes: ["Id", "roleId", "isActive"],
        }
    );

    if (!user || user.isActive === false || !user.roleId) {
        return false;
    }

    const permission =
        await appPermissions.findOne({
            where: {
                slug: permissionSlug,
                isActive: true,
            },
            include: [
                {
                    model: appModules,
                    as: "module",
                    where: {
                        isActive: true,
                    },
                    required: true,
                },
            ],
        });

    if (!permission) {
        return false;
    }

    const assignment =
        await rolePermissions.findOne({
            where: {
                roleId: user.roleId,
                permissionId: permission.Id,
            },
        });

    return !!assignment;
};

const getAllRolesUnfiltered = async () => {
    return await roles.findAll({
        order: [["label", "ASC"], ["name", "ASC"]],
        attributes: ["Id", "name", "label"],
    });
};

const getPermissionMappings = async ({ actorRoleId, permissionId } = {}) => {
    const where = {};
    if (actorRoleId) {
        where.actorRoleId = actorRoleId;
    }
    if (permissionId) {
        where.permissionId = permissionId;
    }

    return await permissionMappings.findAll({
        where,
        include: [
            { model: roles, as: "actorRole", attributes: ["Id", "name", "label"] },
            { model: roles, as: "targetRole", attributes: ["Id", "name", "label"] },
            { model: appPermissions, as: "permission", attributes: ["Id", "name", "slug"] },
        ],
        order: [["targetRoleId", "ASC"]],
    });
};

const updatePermissionMappings = async (actorRoleId, permissionId, mappings = []) => {
    if (!actorRoleId || !permissionId) {
        throw new Error("actorRoleId and permissionId are required");
    }

    if (!Array.isArray(mappings)) {
        throw new Error("mappings must be an array");
    }

    const actorRole = await roles.findByPk(actorRoleId, { attributes: ["Id"] });
    if (!actorRole) {
        throw new Error("Actor role not found");
    }

    const permission = await appPermissions.findByPk(permissionId, { attributes: ["Id"] });
    if (!permission) {
        throw new Error("Permission not found");
    }

    const seenTargetRoleIds = new Set();
    const normalizedMappings = [];

    for (const mapping of mappings) {
        const targetRoleId = mapping?.targetRoleId;
        const scopeType = mapping?.scopeType;

        if (!targetRoleId) {
            throw new Error("Each mapping must include targetRoleId");
        }
        if (!PERMISSION_MAPPING_SCOPE_TYPES.includes(scopeType)) {
            throw new Error(
                `Invalid scopeType "${scopeType}". Allowed: ${PERMISSION_MAPPING_SCOPE_TYPES.join(", ")}`
            );
        }
        if (seenTargetRoleIds.has(targetRoleId)) {
            throw new Error("Duplicate target role in mappings");
        }
        seenTargetRoleIds.add(targetRoleId);

        const targetRole = await roles.findByPk(targetRoleId, { attributes: ["Id"] });
        if (!targetRole) {
            throw new Error(`Target role not found: ${targetRoleId}`);
        }

        normalizedMappings.push({ targetRoleId, scopeType });
    }

    const transaction = await sequelize.transaction();
    try {
        await permissionMappings.destroy({
            where: { actorRoleId, permissionId },
            transaction,
        });

        if (normalizedMappings.length) {
            await permissionMappings.bulkCreate(
                normalizedMappings.map((mapping) => ({
                    Id: utils.genrateUUI(),
                    actorRoleId,
                    permissionId,
                    targetRoleId: mapping.targetRoleId,
                    scopeType: mapping.scopeType,
                })),
                { transaction }
            );
        }

        await transaction.commit();
    } catch (error) {
        await transaction.rollback();
        throw error;
    }

    return {
        message: "Permission mappings updated successfully",
        actorRoleId,
        permissionId,
        count: normalizedMappings.length,
    };
};

module.exports = {
    getPermissionsConfig,
    getRoleFullMatrix,
    getRolePermissions,
    updateRolePermissions,
    getUserPermissions,
    hasPermission,
    createModule,
    createPermission,
    getAllRoles,
    getAllModules,
    getPermissionsByModule,
    updateRole,
    deleteRole,
    updateModule,
    deleteModule,
    updatePermission,
    deletePermission,
    getAllRolesUnfiltered,
    getPermissionMappings,
    updatePermissionMappings,
    PERMISSION_MAPPING_SCOPE_TYPES,
};
