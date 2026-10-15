"use strict";

const db = require("../../models");
const { createError } = require("../../utils/tpqcResponse");

const getUserWithRole = async (userId, transaction = null) => {
    if (!userId) {
        throw createError("Authenticated user ID is missing", 401);
    }

    const user = await db.users.findByPk(userId, {
        attributes: [
            "Id",
            "roleId",
            "stateId",
            "districtId",
            "blockId",
            "isActive",
        ],

        include: [
            {
                model: db.roles,
                as: "role",
                attributes: ["Id", "name", "label", "isTPQA"],
            },
        ],

        transaction,
    });

    if (!user) {
        throw createError("User not found", 401);
    }

    if (user.isActive === false) {
        throw createError("User account is inactive", 403);
    }

    if (!user.role) {
        throw createError("User role is not configured", 403);
    }

    return user;
};

const getCurrentUserContext = async (userId, transaction = null) => {
    const user = await getUserWithRole(userId, transaction);

    const roleName = user.role?.name || null;
    const applicationRole = user.role.isTPQA ? user.roleId : null;

    return {
        user,
        userId: user.Id,
        roleId: user.roleId,
        roleName,
        applicationRole,
        stateId: user.stateId,
        districtId: user.districtId,
        blockId: user.blockId,
    };
};

const assertRole = (context, allowedRoles = []) => {
    if (!context?.user?.role?.isTPQA || !context?.roleId) {
        throw createError(
            `Role "${context?.roleName || "UNKNOWN"}" is not configured for TPQC`,
            403
        );
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(context.roleId)) {
        throw createError(
            `Role "${context.roleName}" is not authorized for this TPQC operation`,
            403
        );
    }
};

const isQuestionApplicableToUser = (
    questionApplicableRole,
    userContext
) => {
    if (!questionApplicableRole) {
        return false;
    }

    if (
        typeof questionApplicableRole === "string" &&
        questionApplicableRole.toUpperCase() === "ALL"
    ) {
        return true;
    }

    let applicableRoleIds = questionApplicableRole;
    if (typeof applicableRoleIds === "string") {
        try {
            applicableRoleIds = JSON.parse(applicableRoleIds);
        } catch {
            applicableRoleIds = [applicableRoleIds];
        }
    }

    if (!Array.isArray(applicableRoleIds)) {
        applicableRoleIds = [applicableRoleIds];
    }

    const roleId =
        typeof userContext === "object"
            ? userContext.roleId
            : userContext;
    return applicableRoleIds.some(
        (applicableRoleId) => String(applicableRoleId) === String(roleId)
    );
};

const getTpqcRoles = async (transaction = null) => {
    const roles = await db.roles.findAll({
        where: { isTPQA: true },
        attributes: ["Id", "name", "label", "isTPQA"],
        order: [["label", "ASC"]],
        transaction,
    });

    return roles.map((role) => ({
        roleId: role.Id,
        roleName: role.name,
        roleLabel: role.label,
        isTPQA: role.isTPQA,
    }));
};

const normalizeApplicableRoleIds = async (
    value,
    transaction = null,
    defaultToAll = true
) => {
    const roles = await db.roles.findAll({
        where: { isTPQA: true },
        attributes: ["Id"],
        transaction,
    });
    const eligibleRoleIds = roles.map((role) => String(role.Id));

    if (value === undefined || value === null || value === "") {
        if (defaultToAll && eligibleRoleIds.length > 0) {
            return eligibleRoleIds;
        }
        throw createError("At least one applicable TPQC role is required");
    }

    const requestedRoleIds = Array.isArray(value) ? value : [value];
    if (
        requestedRoleIds.some(
            (roleId) =>
                typeof roleId === "string" &&
                roleId.trim().toUpperCase() === "ALL"
        )
    ) {
        if (eligibleRoleIds.length === 0) {
            throw createError("No roles are configured for TPQC");
        }
        return eligibleRoleIds;
    }

    const normalizedRoleIds = [
        ...new Set(
            requestedRoleIds
                .filter((roleId) => roleId !== undefined && roleId !== null)
                .map((roleId) => String(roleId).trim())
        ),
    ];

    if (
        normalizedRoleIds.length === 0 ||
        normalizedRoleIds.some(
            (roleId) => !eligibleRoleIds.includes(roleId)
        )
    ) {
        throw createError(
            "applicableRole must contain role IDs configured for TPQC"
        );
    }

    return normalizedRoleIds;
};

module.exports = {
    getUserWithRole,
    getCurrentUserContext,
    assertRole,
    isQuestionApplicableToUser,
    getTpqcRoles,
    normalizeApplicableRoleIds,
};