"use strict";

const express = require("express");
const router = express.Router();
const rolePermissionController = require("../controllers/rolePermissionController");
const authMiddleware = require("../middlewares/authMiddleware");
const checkPermission = require("../middlewares/permissionMiddleware");

// All role management routes require authentication
router.use(authMiddleware);

// 1. Get the master list of all modules and permissions (the UI matrix)
router.get("/permissions-config", checkPermission("roles-admin", "view_roles"), rolePermissionController.getPermissionsConfig);

// 2. Role-based Permissions Configuration
router.get("/role-permissions", checkPermission("roles-admin", "view_roles"), rolePermissionController.getRolePermissions);
router.post("/role-permissions", checkPermission("roles-admin", "assign_permissions"), rolePermissionController.updateRolePermissions);

// 3. Role Management
router.post("/", checkPermission("roles-admin", "manage_roles"), rolePermissionController.createRole);

// 4. Dynamic Module & Permission Management
router.post("/modules", checkPermission("roles-admin", "manage_roles"), rolePermissionController.createModule);
router.post("/permissions", checkPermission("roles-admin", "manage_roles"), rolePermissionController.createPermission);

module.exports = router;
