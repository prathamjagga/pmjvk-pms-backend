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
        return resServerError(res, error);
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
        return resServerError(res, error);
    }
};

/**
 * Update permissions for a specific role.
 */
const updateRolePermissions = async (req, res) => {
    try {
        const { roleId } = req.query;
        const { permissionsData } = req.body;
        if (!roleId) return res.status(400).json({ status: "error", message: "roleId is required" });

        const result = await rolePermissionService.updateRolePermissions(roleId, permissionsData);
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return resServerError(res, error);
    }
};

/**
 * Simple role creation (Name/Label).
 */
const createRole = async (req, res) => {
    try {
        const db = require("../models");
        const { name, label } = req.body;
        const result = await db.roles.create({ name, label });
        return resDocUpdated(res, result);
    } catch (error) {
        console.error(error);
        return resServerError(res, error);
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
        return resServerError(res, error);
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
        return resServerError(res, error);
    }
};

module.exports = {
    getPermissionsConfig,
    getRolePermissions,
    updateRolePermissions,
    createRole,
    createModule,
    createPermission,
};
