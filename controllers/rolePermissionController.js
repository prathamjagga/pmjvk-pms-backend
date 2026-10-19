"use strict";

const rolePermissionService = require("../services/rolePermissionService");
const { resFound, resDocUpdated } = require("../utils/response");
const notificationService = require("../services/notificationService");

const resolveActorId = (req) => req?.user?.userId || req?.user?.id || null;

const safeBroadcast = async (payload) => {
    try {
        await notificationService.notifyUsers({
            ...payload,
            userIds: [payload.createdBy],
        });
    } catch (notificationError) {
        console.error("Failed to create role/permission notifications:", notificationError);
    }
};

/**
 * Fetch the master list of modules and permissions for the UI matrix.
 */
const getPermissionsConfig = async (req, res) => {
    try {
        const config = await rolePermissionService.getPermissionsConfig();
        return resFound(res, config);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Get permissions for a specific role (via roleId query param).
 */
const getRolePermissions = async (req, res) => {
    try {
        const { roleId } = req.query;
        if (!roleId) return res.status(400).json({ status: "error", message: "roleId is required" });

        const permissions = await rolePermissionService.getRolePermissions(roleId);
        return resFound(res, permissions);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Update permissions for a specific role.
 */
const updateRolePermissions = async (req, res) => {
    try {
        const { roleId } = req.query;
        const { data, permissionsData } = req.body;
        const finalData = data || permissionsData;

        if (!roleId || roleId.trim() === "") {
            return res.status(400).json({ status: "error", message: "roleId is required and cannot be empty" });
        }
        if (!finalData) {
            return res.status(400).json({ status: "error", message: "Payload 'data' or 'permissionsData' is required" });
        }
        
        // Validate data structure
        if (!Array.isArray(finalData)) {
            return res.status(400).json({ status: "error", message: "Data must be an array" });
        }
        
        for (const item of finalData) {
            if (!item.moduleId || item.moduleId.trim() === "") {
                return res.status(400).json({ status: "error", message: "Each item must have a valid moduleId" });
            }
            if (typeof item.screenAccess !== "boolean") {
                return res.status(400).json({ status: "error", message: "Each item must have screenAccess as boolean" });
            }
        }

        const actorId = resolveActorId(req);
        const result = await rolePermissionService.updateRolePermissions(roleId, finalData, actorId);
        await safeBroadcast({
            title: "Role Permissions Updated",
            message: `Permissions were updated for role ${roleId}.`,
            type: "ROLE_PERMISSIONS_UPDATED",
            entityType: "ROLE",
            entityId: roleId,
            meta: { totalModules: finalData.length },
            createdBy: actorId,
            updatedBy: actorId,
        });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        if (error.statusCode === 403) {
            return res.status(403).json({ status: "error", message: error.message });
        }
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Simple role creation (Name/Label).
 */
const createRole = async (req, res) => {
    try {
        const db = require("../models");
        const { name, label, description } = req.body;
        const roleLabel = label || name;
        const result = await db.roles.create({ name, label: roleLabel, description });
        await safeBroadcast({
            title: "Role Created",
            message: `Role "${result?.name || name}" was created.`,
            type: "ROLE_CREATED",
            entityType: "ROLE",
            entityId: result?.Id,
            meta: { name: result?.name || name || null, label: result?.label || roleLabel || null },
            createdBy: resolveActorId(req),
            updatedBy: resolveActorId(req),
        });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Create a new module dynamically.
 */
const createModule = async (req, res) => {
    try {
        const result = await rolePermissionService.createModule(req.body);
        await safeBroadcast({
            title: "Module Created",
            message: `Module "${result?.name || req.body?.name || ""}" was created.`,
            type: "MODULE_CREATED",
            entityType: "MODULE",
            entityId: result?.Id,
            createdBy: resolveActorId(req),
            updatedBy: resolveActorId(req),
        });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Create a new permission dynamically.
 */
const createPermission = async (req, res) => {
    try {
        const result = await rolePermissionService.createPermission(req.body);
        await safeBroadcast({
            title: "Permission Created",
            message: `Permission "${result?.name || req.body?.name || ""}" was created.`,
            type: "PERMISSION_CREATED",
            entityType: "PERMISSION",
            entityId: result?.Id,
            createdBy: resolveActorId(req),
            updatedBy: resolveActorId(req),
        });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Fetch roles for the current actor (Roles & Permissions hierarchy).
 * Optional ?officer=true|false filters officer roles.
 */
const getRoles = async (req, res) => {
    try {
        const { officer } = req.query;
        const actorId = req?.user?.userId || req?.user?.id || null;
        const roles = await rolePermissionService.getAllRoles(actorId, { officer });
        return resFound(res, roles);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Fetch all modules.
 */
const getModules = async (req, res) => {
    try {
        const modules = await rolePermissionService.getAllModules();
        return resFound(res, modules);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Fetch permissions for a specific module.
 */
const getPermissions = async (req, res) => {
    try {
        const { moduleId } = req.query;
        const permissions = await rolePermissionService.getPermissionsByModule(moduleId);
        return resFound(res, permissions);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Get consolidated Role Matrix (UI Ready).
 */
const getRoleFullMatrix = async (req, res) => {
    try {
        const { roleId } = req.params;
        if (!roleId) return res.status(400).json({ status: "error", message: "roleId is required" });

        const result = await rolePermissionService.getRoleFullMatrix(roleId);
        return resFound(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Update an existing role.
 */
const updateRole = async (req, res) => {
    try {
        const { roleId } = req.params;
        if (!roleId) return res.status(400).json({ status: "error", message: "roleId is required" });

        const result = await rolePermissionService.updateRole(roleId, req.body);
        await safeBroadcast({
            title: "Role Updated",
            message: `Role ${roleId} was updated.`,
            type: "ROLE_UPDATED",
            entityType: "ROLE",
            entityId: roleId,
            createdBy: resolveActorId(req),
            updatedBy: resolveActorId(req),
        });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        if (error.statusCode === 403) {
            return res.status(403).json({ status: "error", message: error.message });
        }
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Delete an existing role.
 */
const deleteRole = async (req, res) => {
    try {
        const { roleId } = req.params;
        if (!roleId) return res.status(400).json({ status: "error", message: "roleId is required" });

        const result = await rolePermissionService.deleteRole(roleId);
        await safeBroadcast({
            title: "Role Deleted",
            message: `Role ${roleId} was deleted.`,
            type: "ROLE_DELETED",
            entityType: "ROLE",
            entityId: roleId,
            createdBy: resolveActorId(req),
            updatedBy: resolveActorId(req),
        });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Update an existing module.
 */
const updateModule = async (req, res) => {
    try {
        const { moduleId } = req.params;
        if (!moduleId) return res.status(400).json({ status: "error", message: "moduleId is required" });

        const result = await rolePermissionService.updateModule(moduleId, req.body);
        await safeBroadcast({
            title: "Module Updated",
            message: `Module ${moduleId} was updated.`,
            type: "MODULE_UPDATED",
            entityType: "MODULE",
            entityId: moduleId,
            createdBy: resolveActorId(req),
            updatedBy: resolveActorId(req),
        });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Delete an existing module.
 */
const deleteModule = async (req, res) => {
    try {
        const { moduleId } = req.params;
        if (!moduleId) return res.status(400).json({ status: "error", message: "moduleId is required" });

        const result = await rolePermissionService.deleteModule(moduleId);
        await safeBroadcast({
            title: "Module Deleted",
            message: `Module ${moduleId} was deleted.`,
            type: "MODULE_DELETED",
            entityType: "MODULE",
            entityId: moduleId,
            createdBy: resolveActorId(req),
            updatedBy: resolveActorId(req),
        });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Delete an existing permission.
 */
const deletePermission = async (req, res) => {
    try {
        const { permissionId } = req.params;
        if (!permissionId) return res.status(400).json({ status: "error", message: "permissionId is required" });

        const result = await rolePermissionService.deletePermission(permissionId);
        await safeBroadcast({
            title: "Permission Deleted",
            message: `Permission ${permissionId} was deleted.`,
            type: "PERMISSION_DELETED",
            entityType: "PERMISSION",
            entityId: permissionId,
            createdBy: resolveActorId(req),
            updatedBy: resolveActorId(req),
        });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Update an existing permission.
 */
const updatePermission = async (req, res) => {
    try {
        const { permissionId } = req.params;
        if (!permissionId) return res.status(400).json({ status: "error", message: "permissionId is required" });

        const result = await rolePermissionService.updatePermission(permissionId, req.body);
        await safeBroadcast({
            title: "Permission Updated",
            message: `Permission ${permissionId} was updated.`,
            type: "PERMISSION_UPDATED",
            entityType: "PERMISSION",
            entityId: permissionId,
            createdBy: resolveActorId(req),
            updatedBy: resolveActorId(req),
        });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Get permissions for the currently authenticated user.
 */
const getUserPermissions = async (req, res) => {
    try {
        const userId = req.user.userId;
        const result = await rolePermissionService.getUserPermissions(userId);
        return resFound(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

const getAllRolesUnfiltered = async (req, res) => {
    try {
        const rolesList = await rolePermissionService.getAllRolesUnfiltered();
        return resFound(res, rolesList);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

const getPermissionMappings = async (req, res) => {
    try {
        const { actorRoleId, permissionId } = req.query;
        const mappings = await rolePermissionService.getPermissionMappings({
            actorRoleId,
            permissionId,
        });
        return resFound(res, mappings);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

const updatePermissionMappings = async (req, res) => {
    try {
        const { actorRoleId, permissionId } = req.query;
        const { mappings } = req.body;

        if (!actorRoleId || !permissionId) {
            return res.status(400).json({
                status: "error",
                message: "actorRoleId and permissionId query params are required",
            });
        }

        const result = await rolePermissionService.updatePermissionMappings(
            actorRoleId,
            permissionId,
            mappings || []
        );
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

module.exports = {
    getPermissionsConfig,
    getRolePermissions,
    updateRolePermissions,
    createRole,
    createModule,
    createPermission,
    getRoles,
    getModules,
    getPermissions,
    getRoleFullMatrix,
    updateRole,
    deleteRole,
    updateModule,
    deleteModule,
    updatePermission,
    deletePermission,
    getUserPermissions,
    getAllRolesUnfiltered,
    getPermissionMappings,
    updatePermissionMappings,
};
