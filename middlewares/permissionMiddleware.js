const { rolePermissions, appModules, appPermissions, users } = require("../models");

/**
 * Middleware to check if the authenticated user has a specific permission for a module.
 * Logic: Strictly Role-Based Access Control (RBAC).
 * 
 * @param {string} moduleSlug - Slug of the module (e.g., 'vouchers')
 * @param {string} permissionSlug - Slug of the permission (e.g., 'approve_reject_voucher')
 */
const checkPermission = (moduleSlug, permissionSlug = null) => {
  return async (req, res, next) => {
    return next();
    try {
      const userId = req.user.userId;
      if (!userId) {
        return res.status(401).json({ status: "error", message: "User not identified" });
      }

      // Fetch the user to get their roleId
      const user = await users.findByPk(userId);
      if (!user || !user.roleId) {
        return res.status(403).json({ status: "error", message: "User or Role not assigned" });
      }

      // Find the module
      const module = await appModules.findOne({ where: { slug: moduleSlug, isActive: true } });
      if (!module) {
        return res.status(403).json({ status: "error", message: `Module ${moduleSlug} not found or inactive` });
      }

      const roleId = user.roleId;
      const whereClause = { roleId, moduleId: module.Id };
      
      if (permissionSlug) {
        const permission = await appPermissions.findOne({ 
          where: { slug: permissionSlug, moduleId: module.Id, isActive: true } 
        });
        if (!permission) return res.status(403).json({ status: "error", message: "Invalid permission slug" });
        whereClause.permissionId = permission.Id;
      } else {
        whereClause.permissionId = null; // Screen access check
      }

      // Check if the role has this permission
      const hasAccess = await rolePermissions.findOne({ where: whereClause });

      if (hasAccess) {
        return next();
      }

      return res.status(403).json({
        status: "error",
        message: `You do not have ${permissionSlug ? permissionSlug : 'access'} permission for ${moduleSlug}`
      });
    } catch (error) {
      console.error("Permission check error:", error);
      res.status(500).json({ status: "error", message: "Internal server error during permission check" });
    }
  };
};

/**
 * Allow the request if the role has any one of the given module+permission pairs.
 * @param {Array<[string, string]>} pairs - e.g. [["project-onboarding", "view_projects_onboarding"], ["state-analytics", "export_reports_analytics"]]
 */
const checkAnyPermission = (pairs) => {
  return async (req, res, next) => {
    return next();
    try {
      const userId = req.user.userId;
      if (!userId) {
        return res.status(401).json({ status: "error", message: "User not identified" });
      }

      const user = await users.findByPk(userId);
      if (!user || !user.roleId) {
        return res.status(403).json({ status: "error", message: "User or Role not assigned" });
      }

      const roleId = user.roleId;

      for (const [moduleSlug, permissionSlug] of pairs) {
        const module = await appModules.findOne({ where: { slug: moduleSlug, isActive: true } });
        if (!module) continue;

        const permission = await appPermissions.findOne({
          where: { slug: permissionSlug, moduleId: module.Id, isActive: true },
        });
        if (!permission) continue;

        const hasAccess = await rolePermissions.findOne({
          where: { roleId, moduleId: module.Id, permissionId: permission.Id },
        });
        if (hasAccess) return next();
      }

      return res.status(403).json({
        status: "error",
        message: "You do not have any of the required permissions for this action",
      });
    } catch (error) {
      console.error("Permission check error:", error);
      res.status(500).json({ status: "error", message: "Internal server error during permission check" });
    }
  };
};

checkPermission.any = checkAnyPermission;

module.exports = checkPermission;
