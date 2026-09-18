"use strict";

const db = require("../../models");
const { createError } = require("../../utils/tpqcResponse");

/*
 * IMPORTANT:
 *
 * The application role is resolved from the database.
 * We never trust req.body.role.
 *
 * These are the role names already evidenced in the existing
 * PMJVK codebase.
 */
const ROLE_MAP = {
    FO: [
        "Field Officer",
    ],

    STATE: [
        "State Officer",
        "State Agency",
        "PMU State Agency",
    ],

    DISTRICT: [
        "District Officer",
        "District Agency",
        "PMU District Agency",
    ],

    IA: [
        "Implementing Agency",
        "PMU Implementing Agency",
    ],

    /*
     * TPQA must match the actual role.name in your roles table.
     *
     * We deliberately do not invent a database role name.
     */
    TPQA: [
        "TPQA",
        "Third Party Quality Assurance",
        "Third Party Quality Assessment",
        "Third Party Quality Agency",
    ],
};

const NORMALIZE = (value) =>
    String(value || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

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
                attributes: ["Id", "name", "label"],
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

const resolveApplicationRole = (roleName) => {
    const normalizedRole = NORMALIZE(roleName);

    for (const [applicationRole, names] of Object.entries(ROLE_MAP)) {
        const matched = names.some(
            (name) => NORMALIZE(name) === normalizedRole
        );

        if (matched) {
            return applicationRole;
        }
    }

    return null;
};

const getCurrentUserContext = async (userId, transaction = null) => {
    const user = await getUserWithRole(userId, transaction);

    const roleName = user.role?.name || null;
    const applicationRole = resolveApplicationRole(roleName);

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
    if (!context?.applicationRole) {
        throw createError(
            `Role "${context?.roleName || "UNKNOWN"}" is not configured for TPQC`,
            403
        );
    }

    if (!allowedRoles.includes(context.applicationRole)) {
        throw createError(
            `Role "${context.roleName}" is not authorized for this TPQC operation`,
            403
        );
    }
};

const isQuestionApplicableToUser = (
    questionApplicableRole,
    applicationRole
) => {
    if (!questionApplicableRole) {
        return false;
    }

    if (questionApplicableRole === "ALL") {
        return true;
    }

    return questionApplicableRole === applicationRole;
};

module.exports = {
    ROLE_MAP,
    getUserWithRole,
    resolveApplicationRole,
    getCurrentUserContext,
    assertRole,
    isQuestionApplicableToUser,
};