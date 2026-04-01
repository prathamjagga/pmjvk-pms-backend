"use strict";

const { appModules, appPermissions, rolePermissions, roles } = require("../models");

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
    const role = await roles.findByPk(roleId);
    if (!role) {
        throw new Error("Role not found");
    }

    // Clear existing permissions for this role
    await rolePermissions.destroy({ where: { roleId } });

    const recordsToInsert = [];
    for (const item of data) {
        if (item.screenAccess) {
            if (item.permissionIds && item.permissionIds.length > 0) {
                for (const permId of item.permissionIds) {
                    recordsToInsert.push({ roleId, moduleId: item.moduleId, permissionId: permId });
                }
            } else {
                // If screenAccess is true but no permissionIds, it's a "view only" access to the screen
                recordsToInsert.push({ roleId, moduleId: item.moduleId, permissionId: null });
            }
        }
    }

    if (recordsToInsert.length > 0) {
        await rolePermissions.bulkCreate(recordsToInsert);
    }

    return { message: "Role permissions updated successfully" };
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

module.exports = {
    getPermissionsConfig,
    getRolePermissions,
    updateRolePermissions,
    createModule,
    createPermission,
};
