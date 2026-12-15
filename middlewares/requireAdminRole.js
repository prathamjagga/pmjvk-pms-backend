"use strict";

const db = require("../models");

const ADMIN_ROLE_NAMES = new Set(["admin", "ministry admin"]);

const normalizeRoleName = (value) =>
    String(value || "")
        .trim()
        .toLowerCase()
        .replace(/[-_]+/g, " ")
        .replace(/\s+/g, " ");

module.exports = async (req, res, next) => {
    const userId = req.user?.userId || req.user?.id || req.user?.Id;
    if (!userId) {
        return res.status(401).json({
            success: false,
            message: "Authenticated user ID is missing",
        });
    }

    try {
        const user = await db.users.findByPk(userId, {
            attributes: ["Id", "isActive"],
            include: [
                {
                    model: db.roles,
                    as: "role",
                    attributes: ["name", "label"],
                    required: true,
                },
            ],
        });
        const roleNames = [user?.role?.name, user?.role?.label].map(
            normalizeRoleName
        );
        if (
            !user ||
            user.isActive === false ||
            !roleNames.some((name) => ADMIN_ROLE_NAMES.has(name))
        ) {
            return res.status(403).json({
                success: false,
                message: "Administrator access required",
            });
        }
        return next();
    } catch (error) {
        return next(error);
    }
};
