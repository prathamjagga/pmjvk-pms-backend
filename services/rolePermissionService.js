"use strict";

const { appModules, appPermissions, rolePermissions, roles, users } = require("../models");
const utils = require("../utils/generateUniqueId");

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
const updateRolePermissions = async (roleId, data) => {
    console.log(`[updateRolePermissions] Starting update for roleId: ${roleId}`);
    console.log(`[updateRolePermissions] Received data:`, JSON.stringify(data, null, 2));

    // Validate input
    if (!roleId || roleId.toString().trim() === "") {
        throw new Error("Invalid roleId provided");
    }

    const role = await roles.findByPk(roleId);
    if (!role) {
        throw new Error(`Role not found for roleId: ${roleId}`);
    }
    console.log(`[updateRolePermissions] Found role: ${role.name}`);

    // Extract module IDs being updated
    const moduleIdsToUpdate = data.map(item => item.moduleId);
    console.log(`[updateRolePermissions] Modules being updated:`, moduleIdsToUpdate);

    // Clear existing permissions ONLY for modules being updated (preserve other modules' permissions)
    await rolePermissions.destroy({ where: { roleId, moduleId: moduleIdsToUpdate } });
    console.log(`[updateRolePermissions] Cleared existing permissions ONLY for specified modules`);

    const recordsToInsert = [];
    for (const item of data) {
        console.log(`[updateRolePermissions] Processing module: ${item.moduleId}, screenAccess: ${item.screenAccess}`);
        
        if (item.screenAccess) {
            // Verify module exists
            console.log(`[updateRolePermissions] Verifying module existence for moduleId: ${item.moduleId}`);
            const mod = await appModules.findByPk(item.moduleId);
            if (!mod) {
                throw new Error(`Module ID ${item.moduleId} not found in database`);
            }
            console.log(`[updateRolePermissions] Found module: ${mod.name}`);

            if (item.permissionIds && item.permissionIds.length > 0) {
                for (const permId of item.permissionIds) {
                    console.log(`[updateRolePermissions] Verifying permission ${permId} for module ${item.moduleId}`);
                    // Verify permission existence and link to module
                    const perm = await appPermissions.findOne({ where: { Id: permId, moduleId: item.moduleId } });
                    if (!perm) {
                        throw new Error(`Permission ID ${permId} not found or doesn't belong to module ${item.moduleId}`);
                    }
                    recordsToInsert.push({ 
                        Id: utils.genrateUUI(), 
                        roleId, 
                        moduleId: item.moduleId, 
                        permissionId: permId 
                    });
                }
            } else {
                // If screenAccess is true but no permissionIds, it's a "view only" access to the screen
                console.log(`[updateRolePermissions] Adding screen-only access for module ${item.moduleId}`);
                recordsToInsert.push({ 
                    Id: utils.genrateUUI(), 
                    roleId, 
                    moduleId: item.moduleId, 
                    permissionId: null 
                });
            }
        }
    }

    console.log(`[updateRolePermissions] Preparing to insert ${recordsToInsert.length} permission records`);
    
    if (recordsToInsert.length > 0) {
        await rolePermissions.bulkCreate(recordsToInsert);
        console.log(`[updateRolePermissions] Successfully inserted ${recordsToInsert.length} permission records`);
    }

    return { message: "Role permissions updated successfully", recordCount: recordsToInsert.length };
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
        isActive: true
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
        isActive: true
    });
};

/**
 * Get all roles.
 */
const getAllRoles = async () => {
    return await roles.findAll({
        order: [["label", "ASC"]],
    });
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

    return await role.update({
        name: data.name || role.name,
        label: data.label || role.label,
        description: data.description !== undefined ? data.description : role.description,
    });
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

module.exports = {
    getPermissionsConfig,
    getRoleFullMatrix,
    getRolePermissions,
    updateRolePermissions,
    createModule,
    createPermission,
    getAllRoles,
    getAllModules,
    getPermissionsByModule,
    updateRole,
    updatePermission,
};
