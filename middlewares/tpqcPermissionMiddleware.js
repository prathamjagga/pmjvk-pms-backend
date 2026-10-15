"use strict";

const {
    appModules,
    appPermissions,
    rolePermissions,
    users,
} = require("../models");

const TPQC_MODULE_SLUG = "tpqc";

const requireTpqcPermission = (permissionSlugs) => async (req, res, next) => {
    const userId = req.user?.userId || req.user?.id || req.user?.Id;

    if (!userId) {
        return res.status(401).json({
            success: false,
            message: "User not identified",
        });
    }

    try {
        const user = await users.findByPk(userId, {
            attributes: ["roleId"],
        });

        if (!user?.roleId) {
            return res.status(403).json({
                success: false,
                message: "User or role not assigned",
            });
        }

        const module = await appModules.findOne({
            where: { slug: TPQC_MODULE_SLUG, isActive: true },
            attributes: ["Id"],
        });

        if (!module) {
            return res.status(403).json({
                success: false,
                message: "TPQC permission configuration is not available",
            });
        }

        const permissions = await appPermissions.findAll({
            where: {
                moduleId: module.Id,
                slug: permissionSlugs,
                isActive: true,
            },
            attributes: ["Id"],
        });
        const permissionIds = permissions.map((permission) => permission.Id);

        if (permissionIds.length === 0) {
            return res.status(403).json({
                success: false,
                message: "Required TPQC permission is not configured",
            });
        }

        const assignment = await rolePermissions.findOne({
            where: {
                roleId: user.roleId,
                moduleId: module.Id,
                permissionId: permissionIds,
            },
            attributes: ["Id"],
        });

        if (!assignment) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to perform this TPQC action",
            });
        }

        return next();
    } catch (error) {
        return next(error);
    }
};

module.exports = requireTpqcPermission;
