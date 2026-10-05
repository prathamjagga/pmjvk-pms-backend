"use strict";

const { Op } = require("sequelize");
const db = require("../../models");
const utils = require("../../utils/generateUniqueId");

/*
|--------------------------------------------------------------------------
| TPQC ADMIN QUESTIONNAIRE BUILDER SERVICE
|--------------------------------------------------------------------------
|
| Handles:
| - Questionnaire edit
| - Questionnaire delete/deactivate
| - Questionnaire clone/version
| - Heading CRUD
| - Heading reorder
| - Question CRUD
| - Question reorder
| - Dropdown option CRUD
| - Option reorder
|
| IMPORTANT:
| Published questionnaires are immutable.
| Admin must clone a published questionnaire to create a new version.
|
|--------------------------------------------------------------------------
*/

const {
    tpqcQuestionnaires,
    tpqcMainHeadings,
    tpqcQuestions,
    tpqcQuestionOptions,
    tpqcAuditLogs,
    users,
    roles,
    appPermissions,
    sectors,
    projectTypes,
    projectSubTypes,
} = db;

const generateId = () => utils.genrateUUI();

const normalizeRole = (role) => {
    if (!role) return null;

    return String(role)
        .trim()
        .toUpperCase();
};

const normalizeQuestionType = (type) => {
    if (!type) return null;

    return String(type)
        .trim()
        .toUpperCase();
};

const normalizeStatus = (status) => {
    if (!status) return null;

    return String(status)
        .trim()
        .toUpperCase();
};

const assertQuestionnaireQuestionsEditable = (questionnaire) => {
    if (
        !["DRAFT", "PUBLISHED"].includes(
            normalizeStatus(questionnaire.status)
        )
    ) {
        throw new Error(
            "Questions can only be modified on DRAFT or PUBLISHED questionnaires"
        );
    }
};

const isTpqcNoAuthTestMode = () =>
    process.env.TPQC_NO_AUTH === "true" &&
    ["local", "development", "dev", "qa", "staging"].includes(
        (process.env.NODE_ENV || "development").toLowerCase()
    );


/*
|--------------------------------------------------------------------------
| Admin role validation
|--------------------------------------------------------------------------
|
| We do NOT use Field Officer / TPQA / State etc. as admin here.
|
| Change these names ONLY according to your actual roles table.
|
*/

/*
|--------------------------------------------------------------------------
| Get current user + role
|--------------------------------------------------------------------------
*/

const getCurrentUserContext = async (userId, transaction = null) => {

    if (!userId) {
        throw new Error("User ID is required");
    }

    const user = await users.findByPk(userId, {
        include: [
            {
                model: roles,
                as: "role",
                required: false,
            },
        ],
        transaction,
    });

    if (!user) {
        throw new Error("User not found");
    }

    const roleName = user.role?.name
        ? String(user.role.name).trim()
        : null;

    return {
        user,
        userId: user.Id,
        roleName,
    };
};


/*
|--------------------------------------------------------------------------
| Verify Admin
|--------------------------------------------------------------------------
*/

const verifyAdmin = async (userId, transaction = null) => {

    if (isTpqcNoAuthTestMode()) {
        return getCurrentUserContext(userId, transaction);
    }

    const context = await getCurrentUserContext(
        userId,
        transaction
    );

    const rights = context.user.userRights;
    let permissionValues = [];

    if (typeof rights === "string") {
        try {
            permissionValues = JSON.parse(rights);
        } catch {
            permissionValues = rights.split(",");
        }
    } else if (Array.isArray(rights)) {
        permissionValues = rights;
    } else if (rights && typeof rights === "object") {
        permissionValues = rights.permissions || [];
    }

    const hasUserRight = Array.isArray(permissionValues) && permissionValues.some(
        (permission) => String(permission).trim().toUpperCase().startsWith("TPQC_")
    );

    const rolePermission = await db.rolePermissions.findOne({
        where: { roleId: context.user.roleId },
        include: [{
            model: appPermissions,
            as: "permission",
            required: true,
            where: {
                isActive: true,
                slug: { [Op.like]: "TPQC_%" },
            },
            attributes: ["slug"],
        }],
        transaction,
    });

    const hasRolePermission = Boolean(rolePermission);

    if (!hasUserRight && !hasRolePermission) {
        throw new Error(
            "You do not have permission for questionnaire administration"
        );
    }

    return context;
};


/*
|--------------------------------------------------------------------------
| Audit Log
|--------------------------------------------------------------------------
*/

const createAuditLog = async ({
    userId,
    action,
    entityType,
    entityId,
    oldData = null,
    newData = null,
    req = null,
    transaction = null,
}) => {

    await tpqcAuditLogs.create(
        {
            Id: generateId(),

            userId,

            action,

            entityType,

            entityId,

            oldData,

            newData,

            ipAddress:
                req?.headers?.["x-forwarded-for"] ||
                req?.socket?.remoteAddress ||
                null,
        },
        {
            transaction,
        }
    );
};


/*
|--------------------------------------------------------------------------
| Questionnaire
|--------------------------------------------------------------------------
*/


/**
 * UPDATE QUESTIONNAIRE
 */
const updateQuestionnaire = async ({
    userId,
    questionnaireId,
    payload,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                questionnaireId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!questionnaire) {
            throw new Error("Questionnaire not found");
        }

        if (
            normalizeStatus(questionnaire.status) ===
            "PUBLISHED"
        ) {
            throw new Error(
                "Published questionnaire cannot be edited. Please create a new version."
            );
        }

        if (
            ["DEACTIVATED", "INACTIVE"].includes(
                normalizeStatus(questionnaire.status)
            )
        ) {
            throw new Error(
                "Deactivated questionnaire cannot be edited."
            );
        }

        const oldData =
            questionnaire.toJSON();

        const allowedFields = [
            "questionnaireName",
            "sectorId",
            "archetypeId",
            "projectTypeId",
            "unitCost",
        ];

        const updateData = {};

        for (const field of allowedFields) {

            if (
                Object.prototype.hasOwnProperty.call(
                    payload,
                    field
                )
            ) {
                updateData[field] =
                    payload[field];
            }
        }

        if (
            updateData.questionnaireName !==
            undefined
        ) {
            if (
                !String(
                    updateData.questionnaireName
                ).trim()
            ) {
                throw new Error(
                    "questionnaireName cannot be empty"
                );
            }

            updateData.questionnaireName =
                String(
                    updateData.questionnaireName
                ).trim();
        }

        if (
            updateData.unitCost !== undefined &&
            updateData.unitCost !== null
        ) {

            const unitCost =
                Number(updateData.unitCost);

            if (
                Number.isNaN(unitCost) ||
                unitCost < 0
            ) {
                throw new Error(
                    "unitCost must be a valid positive number"
                );
            }

            updateData.unitCost = unitCost;
        }


        /*
        |--------------------------------------------------------------------------
        | Validate actual PMJVK master IDs
        |--------------------------------------------------------------------------
        */

        if (updateData.sectorId) {

            const sector =
                await sectors.findByPk(
                    updateData.sectorId,
                    { transaction }
                );

            if (!sector) {
                throw new Error(
                    "Invalid sectorId"
                );
            }
        }

        if (updateData.projectTypeId) {

            const projectType =
                await projectTypes.findByPk(
                    updateData.projectTypeId,
                    { transaction }
                );

            if (!projectType) {
                throw new Error(
                    "Invalid projectTypeId"
                );
            }
        }

        if (updateData.archetypeId) {

            const archetype =
                await projectSubTypes.findByPk(
                    updateData.archetypeId,
                    { transaction }
                );

            if (!archetype) {
                throw new Error(
                    "Invalid archetypeId"
                );
            }
        }


        await questionnaire.update(
            updateData,
            { transaction }
        );


        await createAuditLog({
            userId,
            action: "UPDATE_QUESTIONNAIRE",
            entityType: "tpqc_questionnaires",
            entityId: questionnaire.Id,
            oldData,
            newData: questionnaire.toJSON(),
            req,
            transaction,
        });


        await transaction.commit();

        return questionnaire;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


/**
 * DELETE / DEACTIVATE QUESTIONNAIRE
 */
const deleteQuestionnaire = async ({
    userId,
    questionnaireId,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                questionnaireId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!questionnaire) {
            throw new Error(
                "Questionnaire not found"
            );
        }

        if (
            normalizeStatus(questionnaire.status) ===
            "PUBLISHED"
        ) {
            throw new Error(
                "Published questionnaire cannot be deleted. Use deactivate instead."
            );
        }

        const oldData =
            questionnaire.toJSON();

        await questionnaire.update(
            {
                status: "DEACTIVATED",
            },
            {
                transaction,
            }
        );

        await createAuditLog({
            userId,
            action: "DEACTIVATE_QUESTIONNAIRE",
            entityType: "tpqc_questionnaires",
            entityId: questionnaire.Id,
            oldData,
            newData: questionnaire.toJSON(),
            req,
            transaction,
        });

        await transaction.commit();

        return questionnaire;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


/**
 * CLONE QUESTIONNAIRE
 *
 * Published Version 1
 *       ↓
 * Draft Version 2
 */
const cloneQuestionnaire = async ({
    userId,
    questionnaireId,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const source =
            await tpqcQuestionnaires.findByPk(
                questionnaireId,
                {
                    include: [
                        {
                            model: tpqcMainHeadings,
                            as: "headings",
                            include: [
                                {
                                    model: tpqcQuestions,
                                    as: "questions",
                                    include: [
                                        {
                                            model: tpqcQuestionOptions,
                                            as: "options",
                                        },
                                    ],
                                },
                            ],
                        },
                    ],
                    transaction,
                }
            );

        if (!source) {
            throw new Error(
                "Questionnaire not found"
            );
        }

        const nextVersion =
            Number(source.version || 1) + 1;

        const newQuestionnaire =
            await tpqcQuestionnaires.create(
                {
                    Id: generateId(),

                    questionnaireName:
                        source.questionnaireName,

                    sectorId:
                        source.sectorId,

                    archetypeId:
                        source.archetypeId,

                    projectTypeId:
                        source.projectTypeId,

                    unitCost:
                        source.unitCost,

                    version:
                        nextVersion,

                    status:
                        "DRAFT",

                    createdBy:
                        userId,

                    publishedAt:
                        null,
                },
                {
                    transaction,
                }
            );

        /*
        |--------------------------------------------------------------------------
        | Clone headings
        |--------------------------------------------------------------------------
        */

        for (
            const sourceHeading of
            source.headings || []
        ) {

            const newHeading =
                await tpqcMainHeadings.create(
                    {
                        Id: generateId(),

                        questionnaireId:
                            newQuestionnaire.Id,

                        headingName:
                            sourceHeading.headingName,

                        headingType:
                            sourceHeading.headingType || "GENERAL",

                        displayOrder:
                            sourceHeading.displayOrder,

                        isActive:
                            sourceHeading.isActive,
                    },
                    {
                        transaction,
                    }
                );


            /*
            |--------------------------------------------------------------------------
            | Clone questions
            |--------------------------------------------------------------------------
            */

            for (
                const sourceQuestion of
                sourceHeading.questions || []
            ) {

                const newQuestion =
                    await tpqcQuestions.create(
                        {
                            Id: generateId(),

                            headingId:
                                newHeading.Id,

                            questionText:
                                sourceQuestion.questionText,

                            questionType:
                                sourceQuestion.questionType,

                            isMandatory:
                                sourceQuestion.isMandatory,

                            applicableRole:
                                sourceQuestion.applicableRole,

                            displayOrder:
                                sourceQuestion.displayOrder,

                            visibleWhen:
                                sourceQuestion.visibleWhen,

                            status:
                                sourceQuestion.status,

                            isActive:
                                sourceQuestion.isActive,

                        },
                        {
                            transaction,
                        }
                    );

                /*
                |--------------------------------------------------------------------------
                | Clone options
                |--------------------------------------------------------------------------
                */

                for (
                    const sourceOption of
                    sourceQuestion.options || []
                ) {

                    await tpqcQuestionOptions.create(
                        {
                            Id: generateId(),

                            questionId:
                                newQuestion.Id,

                            optionValue:
                                sourceOption.optionValue,

                            displayOrder:
                                sourceOption.displayOrder,

                            isActive:
                                sourceOption.isActive,
                        },
                        {
                            transaction,
                        }
                    );
                }
            }
        }

        await createAuditLog({
            userId,
            action: "CLONE_QUESTIONNAIRE",
            entityType: "tpqc_questionnaires",
            entityId: newQuestionnaire.Id,
            oldData: {
                sourceQuestionnaireId:
                    source.Id,
                sourceVersion:
                    source.version,
            },
            newData:
                newQuestionnaire.toJSON(),
            req,
            transaction,
        });


        await transaction.commit();

        return newQuestionnaire;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


/*
|--------------------------------------------------------------------------
| HEADINGS
|--------------------------------------------------------------------------
*/


const addHeading = async ({
    userId,
    questionnaireId,
    payload,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                questionnaireId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!questionnaire) {
            throw new Error(
                "Questionnaire not found"
            );
        }

        if (
            normalizeStatus(questionnaire.status) !==
            "DRAFT"
        ) {
            throw new Error(
                "Headings can only be added to a DRAFT questionnaire"
            );
        }

        const headingName =
            String(
                payload.headingName || ""
            ).trim();

        const headingType = String(
            payload.headingType || "GENERAL"
        ).trim().toUpperCase();

        if (!headingName) {
            throw new Error(
                "headingName is required"
            );
        }

        let displayOrder =
            payload.displayOrder;

        if (
            displayOrder === undefined ||
            displayOrder === null
        ) {

            const maxHeading =
                await tpqcMainHeadings.max(
                    "displayOrder",
                    {
                        where: {
                            questionnaireId,
                        },
                        transaction,
                    }
                );

            displayOrder =
                Number(maxHeading || 0) + 1;
        }

        const heading =
            await tpqcMainHeadings.create(
                {
                    Id: generateId(),

                    questionnaireId,

                    headingName,

                    headingType,

                    displayOrder:
                        Number(displayOrder),

                    isActive:
                        payload.isActive !== false,

                    visibleWhen:
                        payload.visibleWhen ?? null,

                },
                {
                    transaction,
                }
            );


        await createAuditLog({
            userId,
            action: "CREATE_HEADING",
            entityType: "tpqc_main_headings",
            entityId: heading.Id,
            newData: heading.toJSON(),
            req,
            transaction,
        });

        await transaction.commit();

        return heading;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


const updateHeading = async ({
    userId,
    headingId,
    payload,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const heading =
            await tpqcMainHeadings.findByPk(
                headingId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!heading) {
            throw new Error(
                "Heading not found"
            );
        }

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                heading.questionnaireId,
                { transaction }
            );

        if (!questionnaire) {
            throw new Error(
                "Parent questionnaire not found"
            );
        }

        if (
            normalizeStatus(questionnaire.status) !==
            "DRAFT"
        ) {
            throw new Error(
                "Published questionnaire cannot be modified"
            );
        }

        const oldData =
            heading.toJSON();

        const updateData = {};

        if (
            payload.headingName !== undefined
        ) {

            const headingName =
                String(
                    payload.headingName
                ).trim();

            if (!headingName) {
                throw new Error(
                    "headingName cannot be empty"
                );
            }

            updateData.headingName =
                headingName;
        }

        if (
            payload.displayOrder !== undefined
        ) {
            updateData.displayOrder =
                Number(payload.displayOrder);
        }

        if (
            payload.headingType !== undefined
        ) {
            const headingType = String(
                payload.headingType
            ).trim().toUpperCase();

            if (!headingType) {
                throw new Error(
                    "headingType cannot be empty"
                );
            }

            updateData.headingType = headingType;
        }

        if (
            payload.isActive !== undefined
        ) {
            updateData.isActive =
                Boolean(payload.isActive);
        }

        await heading.update(
            updateData,
            { transaction }
        );


        await createAuditLog({
            userId,
            action: "UPDATE_HEADING",
            entityType: "tpqc_main_headings",
            entityId: heading.Id,
            oldData,
            newData: heading.toJSON(),
            req,
            transaction,
        });

        await transaction.commit();

        return heading;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


const deleteHeading = async ({
    userId,
    headingId,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const heading =
            await tpqcMainHeadings.findByPk(
                headingId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!heading) {
            throw new Error(
                "Heading not found"
            );
        }

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                heading.questionnaireId,
                { transaction }
            );

        if (!questionnaire) {
            throw new Error(
                "Parent questionnaire not found"
            );
        }

        if (
            normalizeStatus(questionnaire.status) !==
            "DRAFT"
        ) {
            throw new Error(
                "Published questionnaire cannot be modified"
            );
        }

        const oldData =
            heading.toJSON();

        await heading.update(
            {
                isActive: false,
            },
            {
                transaction,
            }
        );

        await createAuditLog({
            userId,
            action: "DELETE_HEADING",
            entityType: "tpqc_main_headings",
            entityId: heading.Id,
            oldData,
            newData: heading.toJSON(),
            req,
            transaction,
        });

        await transaction.commit();

        return heading;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


const reorderHeadings = async ({
    userId,
    questionnaireId,
    headingIds,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        if (
            !Array.isArray(headingIds) ||
            headingIds.length === 0
        ) {
            throw new Error(
                "headingIds must be a non-empty array"
            );
        }

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                questionnaireId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!questionnaire) {
            throw new Error(
                "Questionnaire not found"
            );
        }

        if (
            normalizeStatus(questionnaire.status) !==
            "DRAFT"
        ) {
            throw new Error(
                "Only DRAFT questionnaires can be reordered"
            );
        }


        const headings =
            await tpqcMainHeadings.findAll({
                where: {
                    questionnaireId,
                    Id: {
                        [Op.in]: headingIds,
                    },
                },
                transaction,
                lock: transaction.LOCK.UPDATE,
            });


        if (
            headings.length !==
            headingIds.length
        ) {
            throw new Error(
                "One or more heading IDs do not belong to this questionnaire"
            );
        }


        for (
            let index = 0;
            index < headingIds.length;
            index++
        ) {

            await tpqcMainHeadings.update(
                {
                    displayOrder:
                        index + 1,
                },
                {
                    where: {
                        Id: headingIds[index],
                        questionnaireId,
                    },
                    transaction,
                }
            );
        }


        await createAuditLog({
            userId,
            action: "REORDER_HEADINGS",
            entityType: "tpqc_questionnaires",
            entityId: questionnaireId,
            newData: {
                headingIds,
            },
            req,
            transaction,
        });

        await transaction.commit();

        return {
            questionnaireId,
            headingIds,
        };

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


/*
|--------------------------------------------------------------------------
| QUESTIONS
|--------------------------------------------------------------------------
*/

const getQuestionnaireQuestions = async ({
    userId,
    questionnaireId,
}) => {
    await verifyAdmin(userId);

    const questionnaire =
        await tpqcQuestionnaires.findByPk(
            questionnaireId,
            {
                include: [
                    {
                        model: tpqcMainHeadings,
                        as: "headings",
                        required: false,
                        separate: true,
                        order: [["displayOrder", "ASC"]],
                        include: [
                            {
                                model: tpqcQuestions,
                                as: "questions",
                                required: false,
                                separate: true,
                                order: [["displayOrder", "ASC"]],
                                include: [
                                    {
                                        model: tpqcQuestionOptions,
                                        as: "options",
                                        required: false,
                                        separate: true,
                                        order: [["displayOrder", "ASC"]],
                                    },
                                ],
                            },
                        ],
                    },
                ],
            }
        );

    if (!questionnaire) {
        throw new Error("Questionnaire not found");
    }

    return questionnaire;
};


const addQuestion = async ({
    userId,
    headingId,
    payload,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const heading =
            await tpqcMainHeadings.findByPk(
                headingId,
                { transaction }
            );

        if (!heading) {
            throw new Error(
                "Heading not found"
            );
        }

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                heading.questionnaireId,
                { transaction }
            );

        if (!questionnaire) {
            throw new Error(
                "Parent questionnaire not found"
            );
        }

        assertQuestionnaireQuestionsEditable(questionnaire);


        const questionText =
            String(
                payload.questionText || ""
            ).trim();

        if (!questionText) {
            throw new Error(
                "questionText is required"
            );
        }


        const questionType =
            normalizeQuestionType(
                payload.questionType
            );

        const allowedTypes = [
            "TEXT",
            "INTEGER",
            "YES_NO",
            "DROPDOWN",
            "DATE",
            "IMAGE",
        ];

        if (
            !allowedTypes.includes(questionType)
        ) {
            throw new Error(
                "Invalid questionType. Allowed: TEXT, INTEGER, YES_NO, DROPDOWN, DATE, IMAGE"
            );
        }


        const applicableRole =
            normalizeRole(
                payload.applicableRole
            );

        const allowedRoles = [
            "FO",
            "TPQA",
            "STATE",
            "DISTRICT",
            "IA",
            "ALL",
        ];

        if (
            !allowedRoles.includes(
                applicableRole
            )
        ) {
            throw new Error(
                "Invalid applicableRole"
            );
        }

        let displayOrder =
            payload.displayOrder;

        if (
            displayOrder === undefined ||
            displayOrder === null
        ) {

            const maxQuestion =
                await tpqcQuestions.max(
                    "displayOrder",
                    {
                        where: {
                            headingId,
                        },
                        transaction,
                    }
                );

            displayOrder =
                Number(maxQuestion || 0) + 1;
        }


        const question =
            await tpqcQuestions.create(
                {
                    Id: generateId(),

                    headingId,

                    questionText,

                    questionType,

                    isMandatory:
                        Boolean(payload.isMandatory),

                    applicableRole,

                    displayOrder:
                        Number(displayOrder),

                    status:
                        payload.isActive === false
                            ? "INACTIVE"
                            : "ACTIVE",

                    isActive:
                        payload.isActive !== false,

                    visibleWhen:
                        payload.visibleWhen ?? null,
                },
                {
                    transaction,
                }
            );

        if (
            questionType === "YES_NO" &&
            payload.autoFollowUps !== false
        ) {
            const noReasonQuestionText =
                String(
                    payload.noReasonQuestionText ||
                    `${questionText} - No reason`
                ).trim();
            const yesImageQuestionText =
                String(
                    payload.yesImageQuestionText ||
                    `${questionText} - Image`
                ).trim();

            await tpqcQuestions.bulkCreate(
                [
                    {
                        Id: generateId(),
                        headingId,
                        questionText: noReasonQuestionText,
                        questionType: "TEXT",
                        isMandatory: false,
                        applicableRole,
                        displayOrder: Number(displayOrder) + 1,
                        status: "ACTIVE",
                        isActive: true,
                        visibleWhen: [
                            {
                                key: question.Id,
                                value: "NO",
                            },
                        ],
                    },
                    {
                        Id: generateId(),
                        headingId,
                        questionText: yesImageQuestionText,
                        questionType: "IMAGE",
                        isMandatory: false,
                        applicableRole,
                        displayOrder: Number(displayOrder) + 2,
                        status: "ACTIVE",
                        isActive: true,
                        visibleWhen: [
                            {
                                key: question.Id,
                                value: "YES",
                            },
                        ],
                    },
                ],
                { transaction }
            );
        }


        /*
        |--------------------------------------------------------------------------
        | Dropdown Options
        |--------------------------------------------------------------------------
        */

        if (
            questionType === "DROPDOWN"
        ) {

            if (
                !Array.isArray(
                    payload.options
                ) ||
                payload.options.length === 0
            ) {
                throw new Error(
                    "Dropdown question requires options"
                );
            }


            for (
                let index = 0;
                index < payload.options.length;
                index++
            ) {

                let option =
                    payload.options[index];

                if (
                    typeof option === "string"
                ) {
                    option = {
                        optionValue: option,
                    };
                }

                const optionValue =
                    String(
                        option.optionValue || ""
                    ).trim();

                if (!optionValue) {
                    throw new Error(
                        "Dropdown option value cannot be empty"
                    );
                }

                await tpqcQuestionOptions.create(
                    {
                        Id: generateId(),

                        questionId:
                            question.Id,

                        optionValue,

                        displayOrder:
                            Number(
                                option.displayOrder ||
                                index + 1
                            ),

                        isActive:
                            option.isActive !== false,
                    },
                    {
                        transaction,
                    }
                );
            }
        }


        /*
        |--------------------------------------------------------------------------
        | YES/NO does not require options
        |--------------------------------------------------------------------------
        |
        | Reason for No is stored with assessment response,
        | not in questionnaire definition.
        |
        */


        await createAuditLog({
            userId,
            action: "CREATE_QUESTION",
            entityType: "tpqc_questions",
            entityId: question.Id,
            newData: question.toJSON(),
            req,
            transaction,
        });


        await transaction.commit();

        return question;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


const updateQuestion = async ({
    userId,
    questionId,
    payload,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const question =
            await tpqcQuestions.findByPk(
                questionId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!question) {
            throw new Error(
                "Question not found"
            );
        }


        const heading =
            await tpqcMainHeadings.findByPk(
                question.headingId,
                { transaction }
            );

        if (!heading) {
            throw new Error(
                "Parent heading not found"
            );
        }


        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                heading.questionnaireId,
                { transaction }
            );

        if (!questionnaire) {
            throw new Error(
                "Parent questionnaire not found"
            );
        }


        assertQuestionnaireQuestionsEditable(questionnaire);


        const oldData =
            question.toJSON();

        const updateData = {};

        if (
            payload.questionText !== undefined
        ) {

            const questionText =
                String(
                    payload.questionText
                ).trim();

            if (!questionText) {
                throw new Error(
                    "questionText cannot be empty"
                );
            }

            updateData.questionText =
                questionText;
        }

        if (
            payload.questionType !== undefined
        ) {

            const questionType =
                normalizeQuestionType(
                    payload.questionType
                );

            const allowedTypes = [
                "TEXT",
                "INTEGER",
                "YES_NO",
                "DROPDOWN",
                "DATE",
                "IMAGE",
            ];

            if (
                !allowedTypes.includes(
                    questionType
                )
            ) {
                throw new Error(
                    "Invalid questionType. Allowed: TEXT, INTEGER, YES_NO, DROPDOWN, DATE, IMAGE"
                );
            }

            updateData.questionType =
                questionType;
        }


        if (
            payload.isMandatory !== undefined
        ) {
            updateData.isMandatory =
                Boolean(
                    payload.isMandatory
                );
        }


        if (
            payload.applicableRole !== undefined
        ) {

            const applicableRole =
                normalizeRole(
                    payload.applicableRole
                );

            const allowedRoles = [
                "FO",
                "TPQA",
                "STATE",
                "DISTRICT",
                "IA",
                "ALL",
            ];

            if (
                !allowedRoles.includes(
                    applicableRole
                )
            ) {
                throw new Error(
                    "Invalid applicableRole"
                );
            }

            updateData.applicableRole =
                applicableRole;
        }


        if (
            payload.displayOrder !== undefined
        ) {

            updateData.displayOrder =
                Number(
                    payload.displayOrder
                );
        }

        if (
            payload.status !== undefined
        ) {

            const status =
                normalizeStatus(
                    payload.status
                );

            if (
                !["ACTIVE", "INACTIVE"].includes(
                    status
                )
            ) {
                throw new Error(
                    "Invalid question status"
                );
            }

            updateData.status =
                status;

            if (payload.isActive === undefined) {
                updateData.isActive =
                    status === "ACTIVE";
            }
        }


        if (
            payload.isActive !== undefined
        ) {

            updateData.isActive =
                Boolean(
                    payload.isActive
                );

            updateData.status =
                updateData.isActive
                    ? "ACTIVE"
                    : "INACTIVE";
        }


        if (
            payload.visibleWhen !== undefined
        ) {
            if (
                payload.visibleWhen !== null &&
                !Array.isArray(payload.visibleWhen)
            ) {
                throw new Error(
                    "visibleWhen must be an array or null"
                );
            }

            updateData.visibleWhen =
                payload.visibleWhen;
        }


        await question.update(
            updateData,
            { transaction }
        );


        /*
        |--------------------------------------------------------------------------
        | Replace dropdown options when options are supplied
        |--------------------------------------------------------------------------
        */

        const resultingType =
            updateData.questionType ||
            question.questionType;

        if (
            resultingType === "DROPDOWN" &&
            payload.options !== undefined
        ) {

            if (
                !Array.isArray(
                    payload.options
                )
            ) {
                throw new Error(
                    "options must be an array"
                );
            }


            await tpqcQuestionOptions.update(
                {
                    isActive: false,
                },
                {
                    where: {
                        questionId,
                    },
                    transaction,
                }
            );


            for (
                let index = 0;
                index < payload.options.length;
                index++
            ) {

                let option =
                    payload.options[index];

                if (
                    typeof option === "string"
                ) {
                    option = {
                        optionValue: option,
                    };
                }

                const optionValue =
                    String(
                        option.optionValue || ""
                    ).trim();

                if (!optionValue) {
                    throw new Error(
                        "Dropdown option value cannot be empty"
                    );
                }


                if (option.Id) {

                    const existing =
                        await tpqcQuestionOptions.findOne(
                            {
                                where: {
                                    Id: option.Id,
                                    questionId,
                                },
                                transaction,
                            }
                        );

                    if (existing) {

                        await existing.update(
                            {
                                optionValue,
                                displayOrder:
                                    index + 1,
                                isActive:
                                    option.isActive !== false,
                            },
                            {
                                transaction,
                            }
                        );

                    } else {

                        await tpqcQuestionOptions.create(
                            {
                                Id: generateId(),
                                questionId,
                                optionValue,
                                displayOrder:
                                    index + 1,
                                isActive:
                                    option.isActive !== false,
                            },
                            {
                                transaction,
                            }
                        );
                    }

                } else {

                    await tpqcQuestionOptions.create(
                        {
                            Id: generateId(),
                            questionId,
                            optionValue,
                            displayOrder:
                                index + 1,
                            isActive:
                                option.isActive !== false,
                        },
                        {
                            transaction,
                        }
                    );
                }
            }
        }

        if (
            updateData.isActive === true &&
            resultingType === "DROPDOWN" &&
            payload.options === undefined
        ) {
            const activeOption =
                await tpqcQuestionOptions.findOne({
                    where: {
                        questionId,
                        isActive: true,
                    },
                    transaction,
                });

            if (!activeOption) {
                const inactiveOptions =
                    await tpqcQuestionOptions.findAll({
                        where: { questionId },
                        transaction,
                    });

                if (inactiveOptions.length === 0) {
                    throw new Error(
                        "Dropdown question must have at least one option before it can be activated"
                    );
                }

                await tpqcQuestionOptions.update(
                    { isActive: true },
                    { where: { questionId }, transaction }
                );
            }
        }


        await createAuditLog({
            userId,
            action: "UPDATE_QUESTION",
            entityType: "tpqc_questions",
            entityId: question.Id,
            oldData,
            newData: question.toJSON(),
            req,
            transaction,
        });


        await transaction.commit();

        return question;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


const deleteQuestion = async ({
    userId,
    questionId,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const question =
            await tpqcQuestions.findByPk(
                questionId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!question) {
            throw new Error(
                "Question not found"
            );
        }


        const heading =
            await tpqcMainHeadings.findByPk(
                question.headingId,
                { transaction }
            );

        if (!heading) {
            throw new Error(
                "Parent heading not found"
            );
        }


        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                heading.questionnaireId,
                { transaction }
            );

        if (!questionnaire) {
            throw new Error(
                "Parent questionnaire not found"
            );
        }


        assertQuestionnaireQuestionsEditable(questionnaire);


        const oldData =
            question.toJSON();


        await question.update(
            {
                isActive: false,
                status: "INACTIVE",
            },
            {
                transaction,
            }
        );


        await createAuditLog({
            userId,
            action: "DELETE_QUESTION",
            entityType: "tpqc_questions",
            entityId: question.Id,
            oldData,
            newData: question.toJSON(),
            req,
            transaction,
        });


        await transaction.commit();

        return question;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


const reorderQuestions = async ({
    userId,
    headingId,
    questionIds,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        if (
            !Array.isArray(questionIds) ||
            questionIds.length === 0
        ) {
            throw new Error(
                "questionIds must be a non-empty array"
            );
        }


        const heading =
            await tpqcMainHeadings.findByPk(
                headingId,
                { transaction }
            );

        if (!heading) {
            throw new Error(
                "Heading not found"
            );
        }


        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                heading.questionnaireId,
                { transaction }
            );

        if (!questionnaire) {
            throw new Error(
                "Questionnaire not found"
            );
        }


        if (
            normalizeStatus(questionnaire.status) !==
            "DRAFT"
        ) {
            throw new Error(
                "Only DRAFT questionnaires can be reordered"
            );
        }


        const questions =
            await tpqcQuestions.findAll({
                where: {
                    headingId,
                    Id: {
                        [Op.in]: questionIds,
                    },
                },
                transaction,
                lock: transaction.LOCK.UPDATE,
            });


        if (
            questions.length !==
            questionIds.length
        ) {
            throw new Error(
                "One or more question IDs do not belong to this heading"
            );
        }


        for (
            let index = 0;
            index < questionIds.length;
            index++
        ) {

            await tpqcQuestions.update(
                {
                    displayOrder:
                        index + 1,
                },
                {
                    where: {
                        Id: questionIds[index],
                        headingId,
                    },
                    transaction,
                }
            );
        }


        await createAuditLog({
            userId,
            action: "REORDER_QUESTIONS",
            entityType: "tpqc_main_headings",
            entityId: headingId,
            newData: {
                questionIds,
            },
            req,
            transaction,
        });


        await transaction.commit();

        return {
            headingId,
            questionIds,
        };

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


/*
|--------------------------------------------------------------------------
| OPTIONS
|--------------------------------------------------------------------------
*/


const addOption = async ({
    userId,
    questionId,
    payload,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const question =
            await tpqcQuestions.findByPk(
                questionId,
                { transaction }
            );

        if (!question) {
            throw new Error(
                "Question not found"
            );
        }


        if (
            normalizeQuestionType(
                question.questionType
            ) !== "DROPDOWN"
        ) {
            throw new Error(
                "Options can only be added to DROPDOWN questions"
            );
        }


        const heading =
            await tpqcMainHeadings.findByPk(
                question.headingId,
                { transaction }
            );

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                heading.questionnaireId,
                { transaction }
            );

        assertQuestionnaireQuestionsEditable(questionnaire);


        const optionValue =
            String(
                payload.optionValue || ""
            ).trim();

        if (!optionValue) {
            throw new Error(
                "optionValue is required"
            );
        }


        let displayOrder =
            payload.displayOrder;

        if (
            displayOrder === undefined ||
            displayOrder === null
        ) {

            const maxOption =
                await tpqcQuestionOptions.max(
                    "displayOrder",
                    {
                        where: {
                            questionId,
                        },
                        transaction,
                    }
                );

            displayOrder =
                Number(maxOption || 0) + 1;
        }


        const option =
            await tpqcQuestionOptions.create(
                {
                    Id: generateId(),

                    questionId,

                    optionValue,

                    displayOrder:
                        Number(displayOrder),

                    isActive:
                        payload.isActive !== false,
                },
                {
                    transaction,
                }
            );


        await createAuditLog({
            userId,
            action: "CREATE_OPTION",
            entityType: "tpqc_question_options",
            entityId: option.Id,
            newData: option.toJSON(),
            req,
            transaction,
        });


        await transaction.commit();

        return option;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


const updateOption = async ({
    userId,
    optionId,
    payload,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const option =
            await tpqcQuestionOptions.findByPk(
                optionId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!option) {
            throw new Error(
                "Option not found"
            );
        }


        const question =
            await tpqcQuestions.findByPk(
                option.questionId,
                { transaction }
            );

        if (!question) {
            throw new Error(
                "Question not found"
            );
        }


        const heading =
            await tpqcMainHeadings.findByPk(
                question.headingId,
                { transaction }
            );

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                heading.questionnaireId,
                { transaction }
            );


        assertQuestionnaireQuestionsEditable(questionnaire);


        const oldData =
            option.toJSON();

        const updateData = {};


        if (
            payload.optionValue !== undefined
        ) {

            const optionValue =
                String(
                    payload.optionValue
                ).trim();

            if (!optionValue) {
                throw new Error(
                    "optionValue cannot be empty"
                );
            }

            updateData.optionValue =
                optionValue;
        }


        if (
            payload.displayOrder !== undefined
        ) {
            updateData.displayOrder =
                Number(
                    payload.displayOrder
                );
        }


        if (
            payload.isActive !== undefined
        ) {
            updateData.isActive =
                Boolean(
                    payload.isActive
                );
        }


        await option.update(
            updateData,
            { transaction }
        );


        await createAuditLog({
            userId,
            action: "UPDATE_OPTION",
            entityType: "tpqc_question_options",
            entityId: option.Id,
            oldData,
            newData: option.toJSON(),
            req,
            transaction,
        });


        await transaction.commit();

        return option;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


const deleteOption = async ({
    userId,
    optionId,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        const option =
            await tpqcQuestionOptions.findByPk(
                optionId,
                {
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!option) {
            throw new Error(
                "Option not found"
            );
        }


        const question =
            await tpqcQuestions.findByPk(
                option.questionId,
                { transaction }
            );

        if (!question) {
            throw new Error(
                "Question not found"
            );
        }


        const heading =
            await tpqcMainHeadings.findByPk(
                question.headingId,
                { transaction }
            );

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                heading.questionnaireId,
                { transaction }
            );


        assertQuestionnaireQuestionsEditable(questionnaire);


        const oldData =
            option.toJSON();


        await option.update(
            {
                isActive: false,
            },
            {
                transaction,
            }
        );


        await createAuditLog({
            userId,
            action: "DELETE_OPTION",
            entityType: "tpqc_question_options",
            entityId: option.Id,
            oldData,
            newData: option.toJSON(),
            req,
            transaction,
        });


        await transaction.commit();

        return option;

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


const reorderOptions = async ({
    userId,
    questionId,
    optionIds,
    req,
}) => {

    const transaction =
        await db.sequelize.transaction();

    try {

        await verifyAdmin(userId, transaction);

        if (
            !Array.isArray(optionIds) ||
            optionIds.length === 0
        ) {
            throw new Error(
                "optionIds must be a non-empty array"
            );
        }


        const question =
            await tpqcQuestions.findByPk(
                questionId,
                { transaction }
            );

        if (!question) {
            throw new Error(
                "Question not found"
            );
        }


        const heading =
            await tpqcMainHeadings.findByPk(
                question.headingId,
                { transaction }
            );

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                heading.questionnaireId,
                { transaction }
            );


        if (
            normalizeStatus(
                questionnaire.status
            ) !== "DRAFT"
        ) {
            throw new Error(
                "Only DRAFT questionnaires can be reordered"
            );
        }


        const options =
            await tpqcQuestionOptions.findAll({
                where: {
                    questionId,
                    Id: {
                        [Op.in]: optionIds,
                    },
                },
                transaction,
                lock: transaction.LOCK.UPDATE,
            });


        if (
            options.length !==
            optionIds.length
        ) {
            throw new Error(
                "One or more option IDs do not belong to this question"
            );
        }


        for (
            let index = 0;
            index < optionIds.length;
            index++
        ) {

            await tpqcQuestionOptions.update(
                {
                    displayOrder:
                        index + 1,
                },
                {
                    where: {
                        Id: optionIds[index],
                        questionId,
                    },
                    transaction,
                }
            );
        }


        await createAuditLog({
            userId,
            action: "REORDER_OPTIONS",
            entityType: "tpqc_questions",
            entityId: questionId,
            newData: {
                optionIds,
            },
            req,
            transaction,
        });


        await transaction.commit();

        return {
            questionId,
            optionIds,
        };

    } catch (error) {

        await transaction.rollback();

        throw error;
    }
};


module.exports = {
    updateQuestionnaire,
    deleteQuestionnaire,
    cloneQuestionnaire,

    addHeading,
    updateHeading,
    deleteHeading,
    reorderHeadings,

    getQuestionnaireQuestions,
    addQuestion,
    updateQuestion,
    deleteQuestion,
    reorderQuestions,

    addOption,
    updateOption,
    deleteOption,
    reorderOptions,
};