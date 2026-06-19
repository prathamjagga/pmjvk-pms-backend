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

// 2. Get permissions for the CURRENT authenticated user (for frontend UI filtering)
router.get("/me/permissions", rolePermissionController.getUserPermissions);

// 2. Role-based Permissions Configuration
router.get("/role-permissions", checkPermission("roles-admin", "view_roles"), rolePermissionController.getRolePermissions);
router.post("/role-permissions", checkPermission("roles-admin", "assign_permissions"), rolePermissionController.updateRolePermissions);
router.put("/role-permissions", checkPermission("roles-admin", "assign_permissions"), rolePermissionController.updateRolePermissions);

// 3. Role Management
router.post("/", checkPermission("roles-admin", "manage_roles"), rolePermissionController.createRole);
router.put("/:roleId", checkPermission("roles-admin", "manage_roles"), rolePermissionController.updateRole);
router.delete("/:roleId", checkPermission("roles-admin", "manage_roles"), rolePermissionController.deleteRole);

// 4. Dynamic Module & Permission Management
router.get("/list", checkPermission.any([["roles-admin", "view_roles"], ["officer-assignment", "view_roles_officer_assignment"]]), rolePermissionController.getRoles);
router.get("/modules-list", checkPermission("roles-admin", "view_roles"), rolePermissionController.getModules);
router.get("/permissions-list", checkPermission("roles-admin", "view_roles"), rolePermissionController.getPermissions);
router.get("/full-matrix/:roleId", checkPermission("roles-admin", "view_roles"), rolePermissionController.getRoleFullMatrix);

router.get("/all-roles", checkPermission("roles-admin", "view_roles"), rolePermissionController.getAllRolesUnfiltered);
router.get("/permission-mappings", checkPermission("roles-admin", "view_roles"), rolePermissionController.getPermissionMappings);
router.put("/permission-mappings", checkPermission("roles-admin", "assign_permissions"), rolePermissionController.updatePermissionMappings);

router.post("/modules", checkPermission("roles-admin", "manage_roles"), rolePermissionController.createModule);
router.put("/modules/:moduleId", checkPermission("roles-admin", "manage_roles"), rolePermissionController.updateModule);
router.delete("/modules/:moduleId", checkPermission("roles-admin", "manage_roles"), rolePermissionController.deleteModule);

router.post("/permissions", checkPermission("roles-admin", "manage_roles"), rolePermissionController.createPermission);
router.put("/permissions/:permissionId", checkPermission("roles-admin", "manage_roles"), rolePermissionController.updatePermission);
router.delete("/permissions/:permissionId", checkPermission("roles-admin", "manage_roles"), rolePermissionController.deletePermission);

module.exports = router;
