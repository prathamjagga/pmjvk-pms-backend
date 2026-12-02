"use strict";

const {
    appModules,
    appPermissions,
    rolePermissions,
    users,
} = require("../models");

const MODULE_SLUG = "cpo-cno-field-visit";

const requireCpoCnoPermission = (permissionSlug) =>
    async (req, res, next) => {
        const userId =
            req.user?.userId || req.user?.id || req.user?.Id;
        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "User not identified",
            });
        }

        try {
            const user = await users.findByPk(userId, {
                attributes: ["Id", "roleId", "isActive"],
            });
            if (!user || user.isActive === false || !user.roleId) {
                return res.status(403).json({
                    success: false,
                    message: "User or role is not active and configured",
                });
            }

            const module = await appModules.findOne({
                where: { slug: MODULE_SLUG, isActive: true },
                attributes: ["Id"],
            });
            if (!module) {
                return res.status(403).json({
                    success: false,
                    message: "CPO/CNO field visit permissions are not configured",
                });
            }

            const permission = await appPermissions.findOne({
                where: {
                    moduleId: module.Id,
                    slug: permissionSlug,
                    isActive: true,
                },
                attributes: ["Id"],
            });
            if (!permission) {
                return res.status(403).json({
                    success: false,
                    message: "Required CPO/CNO permission is not configured",
                });
            }

            const rolePermission = await rolePermissions.findOne({
                where: {
                    roleId: user.roleId,
                    moduleId: module.Id,
                    permissionId: permission.Id,
                },
                attributes: ["Id"],
            });
            if (!rolePermission) {
                return res.status(403).json({
                    success: false,
                    message: "You do not have permission for this CPO/CNO action",
                });
            }

            return next();
        } catch (error) {
            return next(error);
        }
    };

module.exports = requireCpoCnoPermission;
