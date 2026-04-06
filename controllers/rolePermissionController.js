"use strict";

const rolePermissionService = require("../services/rolePermissionService");
const { resServerError, resFound, resDocUpdated } = require("../utils/response");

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

        const result = await rolePermissionService.updateRolePermissions(roleId, finalData);
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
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
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return res.status(500).json({ status: "error", message: error.message || "Server Error", error: error });
    }
};

/**
 * Fetch all roles.
 */
const getRoles = async (req, res) => {
    try {
        const roles = await rolePermissionService.getAllRoles();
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
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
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
};
