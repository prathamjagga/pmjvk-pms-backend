"use strict";

const db = require("../../models");
const { Op } = db.Sequelize;

const {
    getCurrentUserContext,
    assertRole,
    getTpqcRoles,
    normalizeApplicableRoleIds,
} = require("./tpqcRoleService");

const { createError } = require("../../utils/tpqcResponse");

const generateId = () => {
    return require("../../utils/generateUniqueId").genrateUUI();
};

const isTpqcNoAuthTestMode = () =>
    process.env.TPQC_NO_AUTH === "true" &&
    ["local", "development", "dev", "qa", "staging"].includes(
        (process.env.NODE_ENV || "development").toLowerCase()
    );

const hasTpqcPermission = async (
    actorId,
    permission,
    transaction = null
) => {

    if (isTpqcNoAuthTestMode()) {
        return true;
    }

    if (!actorId) {
        return false;
    }

    const user = await db.users.findByPk(
        actorId,
        {
            attributes: [
                "Id",
                "roleId",
                "userRights",
                "isActive",
            ],
            transaction,
        }
    );

    if (!user || user.isActive === false) {
        return false;
    }

    let rights = user.userRights;
    let hasDirectPermission = false;

    if (typeof rights === "string" && rights.trim()) {
        try {
            rights = JSON.parse(rights);
        } catch {
            rights = rights
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean);
        }
    }

    if (Array.isArray(rights)) {
        hasDirectPermission = rights.some(
            (item) =>
                String(item).toUpperCase() ===
                String(permission).toUpperCase()
        );
    }

    if (
        rights &&
        typeof rights === "object"
    ) {
        const permissions =
            Array.isArray(rights.permissions)
                ? rights.permissions
                : [];

        hasDirectPermission = permissions.some(
            (item) =>
                String(item).toUpperCase() ===
                String(permission).toUpperCase()
        );
    }

    if (hasDirectPermission) {
        return true;
    }

    const rolePermission = await db.rolePermissions.findOne({
        where: {
            roleId: user.roleId,
        },
        include: [
            {
                model: db.appPermissions,
                as: "permission",
                required: true,
                where: {
                    slug: String(permission),
                    isActive: true,
                },
            },
        ],
        transaction,
    });

    return Boolean(rolePermission);
};

const VALID_QUESTION_TYPES = [
    "TEXT",
    "INTEGER",
    "YES_NO",
    "DROPDOWN",
    "DATE",
    "IMAGE",
];

const validateQuestion = async (question, transaction) => {
    if (!question?.questionText?.trim()) {
        throw createError("Question text is required");
    }

    if (!VALID_QUESTION_TYPES.includes(question.questionType)) {
        throw createError(
            `Invalid question type. Allowed: ${VALID_QUESTION_TYPES.join(", ")}`
        );
    }

    if (
        question.questionType === "DROPDOWN" &&
        (!Array.isArray(question.options) || question.options.length === 0)
    ) {
        throw createError(
            `Dropdown question "${question.questionText}" requires options`
        );
    }

    return normalizeApplicableRoleIds(
        question.applicableRole,
        transaction
    );

};

const createQuestionnaire = async (payload, actorId) => {
    const transaction = await db.sequelize.transaction();

    try {
        // const context = await getCurrentUserContext(
        //     actorId,
        //     transaction
        // );

        // /*
        //  * Questionnaire administration should only be available
        //  * to application roles that are actually intended to
        //  * administer TPQC.
        //  *
        //  * For now we allow the existing central/national roles
        //  * based on their database names rather than accepting a
        //  * frontend role.
        //  */
        // const allowedAdminRoleNames = [
        //     "Admin",
        //     "Administrator",
        //     "Ministry",
        //     "Ministry Officer",
        //     "PMU",
        //     "PMU Admin",
        //     "PMU Officer",
        // ];

        // if (
        //     !allowedAdminRoleNames.some(
        //         (name) =>
        //             String(name).toLowerCase() ===
        //             String(context.roleName || "").toLowerCase()
        //     )
        // ) {
        //     throw createError(
        //         `Role "${context.roleName}" is not authorized to create questionnaires`,
        //         403
        //     );
        // }

        const hasPermission = await hasTpqcPermission(
            actorId,
            "TPQC_QUESTIONNAIRE_CREATE",
            transaction
        );

        if (!hasPermission) {
            throw createError(
                "You do not have permission to create TPQC questionnaires",
                403
            );
        }

        const {
            questionnaireName,
            sectorId,
            archetypeId,
            projectTypeId,
            unitCost,
            headings = [],
        } = payload || {};

        const normalizedArchetypeId =
            archetypeId === null || archetypeId === undefined
                ? null
                : String(archetypeId).trim() || null;

        if (!questionnaireName?.trim()) {
            throw createError("questionnaireName is required");
        }

        if (!sectorId) {
            throw createError("sectorId is required");
        }

        if (!projectTypeId) {
            throw createError("projectTypeId is required");
        }

        // if (!Array.isArray(headings) || headings.length === 0) {
        //     throw createError("At least one main heading is required");
        // }

        const questions = headings.flatMap(
            (heading) => heading?.questions || []
        );
        const suppliedQuestionIds = new Set(
            questions
                .map((question) => question?.questionId)
                .filter(Boolean)
                .map(String)
        );

        const resolveVisibleWhen = (question) => {
            if (!Array.isArray(question.visibleWhen)) {
                return null;
            }

            return question.visibleWhen.map((condition) => {
                if (
                    !condition?.key ||
                    !suppliedQuestionIds.has(String(condition.key))
                ) {
                    throw createError(
                        "visibleWhen.key must contain an actual questionId from this questionnaire"
                    );
                }

                return {
                    key: String(condition.key),
                    value: condition.value,
                };
            });
        };

        // Validate sector
        const sector = await db.sectors.findByPk(sectorId, {
            transaction,
        });

        if (!sector) {
            throw createError("Sector not found", 404);
        }

        // Archetype is optional because some project types do not have one.
        if (normalizedArchetypeId) {
            const archetype = await db.projectSubTypes.findByPk(
                normalizedArchetypeId,
                { transaction }
            );

            if (!archetype) {
                throw createError(
                    "Archetype / Project Sub Type not found",
                    404
                );
            }
        }

        const projectType = await db.projectTypes.findByPk(
            projectTypeId,
            { transaction }
        );

        if (!projectType) {
            throw createError("Project Type not found", 404);
        }

        /*
         * Create questionnaire
         */
        const questionnaireId = generateId();

        const questionnaire =
            await db.tpqcQuestionnaires.create(
                {
                    Id: questionnaireId,
                    questionnaireName: questionnaireName.trim(),
                    sectorId,
                    archetypeId: normalizedArchetypeId,
                    projectTypeId,
                    unitCost: unitCost ?? null,
                    version: 1,
                    status: "DRAFT",
                    createdBy: actorId,
                },
                { transaction }
            );

        /*
         * Create headings + questions + options
         */
        for (let headingIndex = 0; headingIndex < headings.length; headingIndex++) {
            const headingPayload = headings[headingIndex];

            if (!headingPayload?.headingName?.trim()) {
                throw createError(
                    `Heading ${headingIndex + 1}: headingName is required`
                );
            }

            const headingId = generateId();

            await db.tpqcMainHeadings.create(
                {
                    Id: headingId,
                    questionnaireId,
                    headingName: headingPayload.headingName.trim(),
                    headingType: String(
                        headingPayload.headingType || "GENERAL"
                    ).trim().toUpperCase(),
                    displayOrder:
                        headingPayload.displayOrder ?? headingIndex + 1,
                    isActive: true,
                },
                { transaction }
            );

            const questions = Array.isArray(
                headingPayload.questions
            )
                ? headingPayload.questions
                : [];

            if (questions.length === 0) {
                throw createError(
                    `Heading "${headingPayload.headingName}" must contain at least one question`
                );
            }

            const orderedQuestions = questions
                .map((questionPayload, index) => ({
                    questionPayload,
                    index,
                    requestedOrder:
                        questionPayload?.displayOrder ?? index + 1,
                }))
                .sort(
                    (left, right) =>
                        Number(left.requestedOrder) -
                            Number(right.requestedOrder) ||
                        left.index - right.index
                );
            let nextDisplayOrder = 1;

            for (
                let questionIndex = 0;
                questionIndex < orderedQuestions.length;
                questionIndex++
            ) {
                const questionPayload =
                    orderedQuestions[questionIndex].questionPayload;

                const applicableRole = await validateQuestion(
                    questionPayload,
                    transaction
                );

                const questionId =
                    questionPayload.questionId || generateId();
                const questionDisplayOrder = nextDisplayOrder++;

                await db.tpqcQuestions.create(
                    {
                        Id: questionId,
                        headingId,
                        questionText:
                            questionPayload.questionText.trim(),
                        questionType:
                            questionPayload.questionType,
                        isMandatory:
                            Boolean(questionPayload.isMandatory),
                        applicableRole:
                            applicableRole,
                        displayOrder:
                            questionDisplayOrder,
                        status: "ACTIVE",
                        isActive: true,
                        visibleWhen:
                            resolveVisibleWhen(questionPayload),
                    },
                    { transaction }
                );

                if (
                    questionPayload.questionType === "YES_NO" &&
                    questionPayload.autoFollowUps !== false
                ) {
                    const followUpRole =
                        applicableRole;
                    const noReasonQuestionText =
                        String(
                            questionPayload.noReasonQuestionText ||
                            `${questionPayload.questionText.trim()} - No reason`
                        ).trim();
                    const yesImageQuestionText =
                        String(
                            questionPayload.yesImageQuestionText ||
                            `${questionPayload.questionText.trim()} - Image`
                        ).trim();

                    await db.tpqcQuestions.bulkCreate(
                        [
                            {
                                Id: generateId(),
                                headingId,
                                questionText: noReasonQuestionText,
                                questionType: "TEXT",
                                isMandatory: false,
                                applicableRole: followUpRole,
                                displayOrder: nextDisplayOrder++,
                                status: "ACTIVE",
                                isActive: true,
                                visibleWhen: [
                                    {
                                        key: questionId,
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
                                applicableRole: followUpRole,
                                displayOrder: nextDisplayOrder++,
                                status: "ACTIVE",
                                isActive: true,
                                visibleWhen: [
                                    {
                                        key: questionId,
                                        value: "YES",
                                    },
                                ],
                            },
                        ],
                        { transaction }
                    );
                }

                /*
                 * Dropdown options
                 */
                if (questionPayload.questionType === "DROPDOWN") {
                    for (
                        let optionIndex = 0;
                        optionIndex < questionPayload.options.length;
                        optionIndex++
                    ) {
                        const option =
                            questionPayload.options[optionIndex];

                        const optionValue =
                            typeof option === "string"
                                ? option
                                : option?.optionValue;

                        if (!optionValue?.trim()) {
                            throw createError(
                                `Empty dropdown option for question "${questionPayload.questionText}"`
                            );
                        }

                        await db.tpqcQuestionOptions.create(
                            {
                                Id: generateId(),
                                questionId,
                                optionValue: optionValue.trim(),
                                displayOrder: optionIndex + 1,
                                isActive: true,
                            },
                            { transaction }
                        );
                    }

                    if (
                        questionPayload.autoFollowUps !== false &&
                        questionPayload.options.some((option) => {
                            const optionValue =
                                typeof option === "string"
                                    ? option
                                    : option?.optionValue;

                            return String(optionValue || "")
                                .trim()
                                .toUpperCase() === "NO";
                        })
                    ) {
                        await db.tpqcQuestions.create(
                            {
                                Id: generateId(),
                                headingId,
                                questionText: String(
                                    questionPayload.noReasonQuestionText ||
                                    `${questionPayload.questionText.trim()} - No reason`
                                ).trim(),
                                questionType: "TEXT",
                                isMandatory: false,
                                applicableRole,
                                displayOrder: nextDisplayOrder++,
                                status: "ACTIVE",
                                isActive: true,
                                visibleWhen: [
                                    {
                                        key: questionId,
                                        value: "NO",
                                    },
                                ],
                            },
                            { transaction }
                        );
                    }
                }
            }
        }

        /*
         * Audit log
         */
        await db.tpqcAuditLogs.create(
            {
                Id: generateId(),
                userId: actorId,
                action: "CREATE_QUESTIONNAIRE",
                entityType: "tpqc_questionnaires",
                entityId: questionnaireId,
                newData: {
                    questionnaireName,
                    sectorId,
                    archetypeId,
                    projectTypeId,
                    unitCost,
                },
            },
            { transaction }
        );

        await transaction.commit();

        return getQuestionnaireById(questionnaireId);
    } catch (error) {
        await transaction.rollback();
        throw error;
    }
};

const questionnaireInclude = [
    {
        model: db.sectors,
        as: "sector",
        attributes: ["Id", "name", "label"],
    },

    {
        model: db.projectTypes,
        as: "projectType",
        attributes: ["Id", "name", "label"],
    },

    {
        model: db.projectSubTypes,
        as: "archetype",
        attributes: ["Id", "name", "label"],
    },

    {
        model: db.users,
        as: "creator",
        attributes: ["Id", "name", "username"],
    },

    {
        model: db.tpqcMainHeadings,
        as: "headings",
        required: false,
        where: {
            isActive: true,
        },
        include: [
            {
                model: db.tpqcQuestions,
                as: "questions",
                required: false,
                where: {
                    isActive: true,
                },
                include: [
                    {
                        model: db.tpqcQuestionOptions,
                        as: "options",
                        required: false,
                        where: {
                            isActive: true,
                        },
                        separate: true,
                        order: [["displayOrder", "ASC"]],
                    },
                ],
                separate: true,
                order: [["displayOrder", "ASC"]],
            },
        ],
        separate: true,
        order: [["displayOrder", "ASC"]],
    },
];

const getQuestionnaireById = async (id, transaction = null) => {
    const questionnaire =
        await db.tpqcQuestionnaires.findByPk(id, {
            include: questionnaireInclude,
            transaction,
        });

    if (!questionnaire) {
        throw createError("Questionnaire not found", 404);
    }

    return questionnaire;
};

const listQuestionnaires = async (query = {}) => {
    const where = {};

    if (query.status) {
        where.status = query.status;
    }

    if (query.sectorId) {
        where.sectorId = query.sectorId;
    }

    if (query.projectTypeId) {
        where.projectTypeId = query.projectTypeId;
    }

    if (query.archetypeId) {
        where.archetypeId = query.archetypeId;
    }

    return db.tpqcQuestionnaires.findAll({
        where,
        include: [
            {
                model: db.sectors,
                as: "sector",
                attributes: ["Id", "name", "label"],
            },
            {
                model: db.projectTypes,
                as: "projectType",
                attributes: ["Id", "name", "label"],
            },
            {
                model: db.projectSubTypes,
                as: "archetype",
                attributes: ["Id", "name", "label"],
            },
        ],
        order: [
            ["createdAt", "DESC"],
            ["version", "DESC"],
        ],
    });
};

const publishQuestionnaire = async (id, actorId) => {
    const transaction = await db.sequelize.transaction();

    try {
        // const context = await getCurrentUserContext(
        //     actorId,
        //     transaction
        // );

        // const allowedAdminRoleNames = [
        //     "Admin",
        //     "Administrator",
        //     "Ministry",
        //     "Ministry Officer",
        //     "PMU",
        //     "PMU Admin",
        //     "PMU Officer",
        // ];

        // if (
        //     !allowedAdminRoleNames.some(
        //         (name) =>
        //             name.toLowerCase() ===
        //             String(context.roleName || "").toLowerCase()
        //     )
        // ) {
        //     throw createError(
        //         `Role "${context.roleName}" is not authorized to publish questionnaires`,
        //         403
        //     );
        // }

        const hasPermission = await hasTpqcPermission(
            actorId,
            "TPQC_QUESTIONNAIRE_PUBLISH",
            transaction
        );

        if (!hasPermission) {
            throw createError(
                "You do not have permission to publish TPQC questionnaires",
                403
            );
        }

        const questionnaire =
            await db.tpqcQuestionnaires.findByPk(id, {
                include: [
                    {
                        model: db.tpqcMainHeadings,
                        as: "headings",
                        where: { isActive: true },
                        required: false,
                    },
                ],
                transaction,
            });

        if (!questionnaire) {
            throw createError("Questionnaire not found", 404);
        }

        if (questionnaire.status === "PUBLISHED") {
            throw createError("Questionnaire is already published");
        }

        if (!questionnaire.headings?.length) {
            throw createError(
                "Questionnaire must contain at least one heading"
            );
        }

        questionnaire.status = "PUBLISHED";
        questionnaire.publishedAt = new Date();

        await questionnaire.save({ transaction });

        await db.tpqcAuditLogs.create(
            {
                Id: generateId(),
                userId: actorId,
                action: "PUBLISH_QUESTIONNAIRE",
                entityType: "tpqc_questionnaires",
                entityId: id,
                newData: {
                    status: "PUBLISHED",
                },
            },
            { transaction }
        );

        await transaction.commit();

        return getQuestionnaireById(id);
    } catch (error) {
        await transaction.rollback();
        throw error;
    }
};

const deactivateQuestionnaire = async (id, actorId) => {
    const transaction = await db.sequelize.transaction();

    try {
        const hasPermission =
            await hasTpqcPermission(
                actorId,
                "TPQC_QUESTIONNAIRE_DEACTIVATE",
                transaction
            ) ||
            await hasTpqcPermission(
                actorId,
                "TPQC_QUESTIONNAIRE_MANAGE",
                transaction
            );

        if (!hasPermission) {
            throw createError(
                "You do not have permission to deactivate TPQC questionnaires",
                403
            );
        }

        const questionnaire =
            await db.tpqcQuestionnaires.findByPk(id, {
                transaction,
                lock: transaction.LOCK.UPDATE,
            });

        if (!questionnaire) {
            throw createError("Questionnaire not found", 404);
        }

        const oldStatus = questionnaire.status;
        questionnaire.status = "INACTIVE";

        await questionnaire.save({ transaction });

        await db.tpqcAuditLogs.create(
            {
                Id: generateId(),
                userId: actorId,
                action: "DEACTIVATE_QUESTIONNAIRE",
                entityType: "tpqc_questionnaires",
                entityId: id,
                oldData: { status: oldStatus },
                newData: {
                    status: "INACTIVE",
                },
            },
            { transaction }
        );

        const result = await getQuestionnaireById(id, transaction);
        await transaction.commit();
        return result;
    } catch (error) {
        if (!transaction.finished) {
            await transaction.rollback();
        }
        throw error;
    }
};

const activateQuestionnaire = async (id, actorId) => {
    const transaction = await db.sequelize.transaction();

    try {
        const hasPermission =
            await hasTpqcPermission(
                actorId,
                "TPQC_QUESTIONNAIRE_PUBLISH",
                transaction
            ) ||
            await hasTpqcPermission(
                actorId,
                "TPQC_QUESTIONNAIRE_MANAGE",
                transaction
            );

        if (!hasPermission) {
            throw createError(
                "You do not have permission to activate TPQC questionnaires",
                403
            );
        }

        const questionnaire = await db.tpqcQuestionnaires.findByPk(id, {
            transaction,
            lock: transaction.LOCK.UPDATE,
        });

        if (!questionnaire) {
            throw createError("Questionnaire not found", 404);
        }

        const status = String(questionnaire.status || "")
            .trim()
            .toUpperCase();

        if (status === "PUBLISHED") {
            throw createError("Questionnaire is already active");
        }

        if (!["INACTIVE", "DEACTIVATED"].includes(status)) {
            throw createError(
                "Only a deactivated questionnaire can be activated"
            );
        }

        const activeHeading = await db.tpqcMainHeadings.findOne({
            where: {
                questionnaireId: id,
                isActive: true,
            },
            transaction,
        });

        if (!activeHeading) {
            throw createError(
                "Questionnaire must contain at least one active heading"
            );
        }

        questionnaire.status = "PUBLISHED";
        questionnaire.publishedAt = questionnaire.publishedAt || new Date();
        await questionnaire.save({ transaction });

        await db.tpqcAuditLogs.create(
            {
                Id: generateId(),
                userId: actorId,
                action: "ACTIVATE_QUESTIONNAIRE",
                entityType: "tpqc_questionnaires",
                entityId: id,
                newData: { status: "PUBLISHED" },
            },
            { transaction }
        );

        const result = await getQuestionnaireById(id, transaction);
        await transaction.commit();
        return result;
    } catch (error) {
        if (!transaction.finished) {
            await transaction.rollback();
        }
        throw error;
    }
};

module.exports = {
    createQuestionnaire,
    getQuestionnaireById,
    listQuestionnaires,
    publishQuestionnaire,
    deactivateQuestionnaire,
    activateQuestionnaire,
    getTpqcRoles,
};