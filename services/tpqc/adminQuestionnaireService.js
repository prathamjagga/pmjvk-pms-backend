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
| Published questionnaire metadata remains immutable. Question records can
| be edited in place through the question-management endpoints.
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
const {
    normalizeApplicableRoleIds,
} = require("./tpqcRoleService");

const generateId = () => utils.genrateUUI();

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

const deactivateDependentQuestions = async ({
    userId,
    questionId,
    headingId,
    req,
    transaction,
}) => {
    const dependentQuestions =
        await tpqcQuestions.findAll({
            where: {
                headingId,
                Id: { [Op.ne]: questionId },
            },
            transaction,
            lock: transaction.LOCK.UPDATE,
        });

    const dependentsByController = new Map();

    for (const dependentQuestion of dependentQuestions) {
        const conditions =
            Array.isArray(dependentQuestion.visibleWhen)
                ? dependentQuestion.visibleWhen
                : [];

        for (const condition of conditions) {
            if (!condition?.key) {
                continue;
            }

            const controllerId = String(condition.key);
            const dependents =
                dependentsByController.get(controllerId) || [];

            dependents.push(dependentQuestion);
            dependentsByController.set(
                controllerId,
                dependents
            );
        }
    }

    const pendingControllerIds = [String(questionId)];
    const visitedQuestionIds = new Set([String(questionId)]);

    while (pendingControllerIds.length > 0) {
        const controllerId = pendingControllerIds.shift();
        const dependents =
            dependentsByController.get(controllerId) || [];

        for (const dependentQuestion of dependents) {
            const dependentId = String(dependentQuestion.Id);

            if (visitedQuestionIds.has(dependentId)) {
                continue;
            }

            visitedQuestionIds.add(dependentId);
            pendingControllerIds.push(dependentId);

            if (
                dependentQuestion.isActive === false &&
                normalizeStatus(dependentQuestion.status) === "INACTIVE"
            ) {
                continue;
            }

            const oldData = dependentQuestion.toJSON();

            await dependentQuestion.update(
                {
                    isActive: false,
                    status: "INACTIVE",
                },
                { transaction }
            );

            await createAuditLog({
                userId,
                action: "DEACTIVATE_DEPENDENT_QUESTION",
                entityType: "tpqc_questions",
                entityId: dependentQuestion.Id,
                oldData,
                newData: dependentQuestion.toJSON(),
                req,
                transaction,
            });
        }
    }
};

const activateDependentQuestions = async ({
    userId,
    questionId,
    headingId,
    req,
    transaction,
}) => {
    const dependentQuestions =
        await tpqcQuestions.findAll({
            where: {
                headingId,
                Id: { [Op.ne]: questionId },
            },
            transaction,
            lock: transaction.LOCK.UPDATE,
        });
    const dependentsByController = new Map();

    for (const dependentQuestion of dependentQuestions) {
        const conditions =
            Array.isArray(dependentQuestion.visibleWhen)
                ? dependentQuestion.visibleWhen
                : [];

        for (const condition of conditions) {
            if (!condition?.key) {
                continue;
            }

            const controllerId = String(condition.key);
            const dependents =
                dependentsByController.get(controllerId) || [];

            dependents.push(dependentQuestion);
            dependentsByController.set(controllerId, dependents);
        }
    }

    const pendingControllerIds = [String(questionId)];
    const visitedQuestionIds = new Set([String(questionId)]);

    while (pendingControllerIds.length > 0) {
        const controllerId = pendingControllerIds.shift();
        const dependents =
            dependentsByController.get(controllerId) || [];

        for (const dependentQuestion of dependents) {
            const dependentId = String(dependentQuestion.Id);

            if (visitedQuestionIds.has(dependentId)) {
                continue;
            }

            visitedQuestionIds.add(dependentId);
            pendingControllerIds.push(dependentId);

            if (
                dependentQuestion.isActive === true &&
                normalizeStatus(dependentQuestion.status) === "ACTIVE"
            ) {
                continue;
            }

            const oldData = dependentQuestion.toJSON();

            await dependentQuestion.update(
                {
                    isActive: true,
                    status: "ACTIVE",
                },
                { transaction }
            );

            await createAuditLog({
                userId,
                action: "ACTIVATE_DEPENDENT_QUESTION",
                entityType: "tpqc_questions",
                entityId: dependentQuestion.Id,
                oldData,
                newData: dependentQuestion.toJSON(),
                req,
                transaction,
            });
        }
    }
};

const orderQuestionsWithDependents = (questions = []) => {
    const orderedQuestions = questions
        .map((question, index) => ({
            question:
                typeof question.toJSON === "function"
                    ? question.toJSON()
                    : question,
            index,
        }))
        .sort(
            (left, right) =>
                Number(left.question.displayOrder || 0) -
                    Number(right.question.displayOrder || 0) ||
                left.index - right.index
        );
    const questionsByController = new Map();

    for (const { question } of orderedQuestions) {
        const conditions = Array.isArray(question.visibleWhen)
            ? question.visibleWhen
            : [];

        for (const condition of conditions) {
            if (!condition?.key) {
                continue;
            }

            const controllerId = String(condition.key);
            const dependents =
                questionsByController.get(controllerId) || [];

            dependents.push(question);
            questionsByController.set(controllerId, dependents);
        }
    }

    const result = [];
    const visitedQuestionIds = new Set();

    const appendQuestionAndDependents = (question) => {
        const questionId = String(question.Id);

        if (visitedQuestionIds.has(questionId)) {
            return;
        }

        visitedQuestionIds.add(questionId);
        result.push(question);

        for (
            const dependent of
            questionsByController.get(questionId) || []
        ) {
            appendQuestionAndDependents(dependent);
        }
    };

    for (const { question } of orderedQuestions) {
        appendQuestionAndDependents(question);
    }

    return result.map((question, index) => ({
        ...question,
        displayOrder: index + 1,
    }));
};

const ensureYesNoFollowUps = async ({
    question,
    userId,
    req,
    transaction,
    payload = {},
}) => {
    if (
        normalizeQuestionType(question.questionType) !== "YES_NO" ||
        payload.autoFollowUps === false
    ) {
        return [];
    }

    const questionsInHeading =
        await tpqcQuestions.findAll({
            where: { headingId: question.headingId },
            transaction,
            lock: transaction.LOCK.UPDATE,
        });
    const existingConditions = questionsInHeading.flatMap(
        (candidate) =>
            (Array.isArray(candidate.visibleWhen)
                ? candidate.visibleWhen
                : []
            ).map((condition) => ({
                condition,
            }))
    );
    const missingFollowUps = [
        {
            value: "NO",
            questionType: "TEXT",
            questionText: String(
                payload.noReasonQuestionText ||
                `${question.questionText} - No reason`
            ).trim(),
        },
        {
            value: "YES",
            questionType: "IMAGE",
            questionText: String(
                payload.yesImageQuestionText ||
                `${question.questionText} - Image`
            ).trim(),
        },
    ].filter(
        (followUp) =>
            !existingConditions.some(
                ({ condition }) =>
                    String(condition?.key) === String(question.Id) &&
                    String(condition?.value).toUpperCase() === followUp.value
            )
    );

    if (missingFollowUps.length === 0) {
        return [];
    }

    const maxOrder = await tpqcQuestions.max("displayOrder", {
        where: { headingId: question.headingId },
        transaction,
    });
    const startOrder = Number(maxOrder || 0) + 1;
    const isActive =
        question.isActive !== false &&
        normalizeStatus(question.status) !== "INACTIVE";
    const createdIds = [];

    for (
        let index = 0;
        index < missingFollowUps.length;
        index++
    ) {
        const followUp = missingFollowUps[index];
        const created =
            await tpqcQuestions.create(
                {
                    Id: generateId(),
                    headingId: question.headingId,
                    questionText: followUp.questionText,
                    questionType: followUp.questionType,
                    isMandatory: false,
                    applicableRole: question.applicableRole,
                    displayOrder: startOrder + index,
                    status: isActive ? "ACTIVE" : "INACTIVE",
                    isActive,
                    visibleWhen: [
                        {
                            key: question.Id,
                            value: followUp.value,
                        },
                    ],
                },
                { transaction }
            );

        createdIds.push(created.Id);

        await createAuditLog({
            userId,
            action: "CREATE_QUESTION_FOLLOW_UP",
            entityType: "tpqc_questions",
            entityId: created.Id,
            newData: created.toJSON(),
            req,
            transaction,
        });
    }

    return createdIds;
};

const ensureDropdownNoReasonFollowUp = async ({
    question,
    userId,
    req,
    transaction,
    payload = {},
}) => {
    if (
        normalizeQuestionType(question.questionType) !== "DROPDOWN" ||
        payload.autoFollowUps === false
    ) {
        return [];
    }

    const noOptions = await tpqcQuestionOptions.findAll({
        where: {
            questionId: question.Id,
            isActive: true,
        },
        transaction,
    });

    if (
        !noOptions.some(
            (option) =>
                String(option.optionValue || "").trim().toUpperCase() ===
                "NO"
        )
    ) {
        return [];
    }

    const headingQuestions = await tpqcQuestions.findAll({
        where: { headingId: question.headingId },
        transaction,
        lock: transaction.LOCK.UPDATE,
    });
    const alreadyExists = headingQuestions.some(
        (candidate) =>
            String(candidate.Id) !== String(question.Id) &&
            normalizeQuestionType(candidate.questionType) === "TEXT" &&
            Array.isArray(candidate.visibleWhen) &&
            candidate.visibleWhen.some(
                (condition) =>
                    String(condition?.key) === String(question.Id) &&
                    String(condition?.value).trim().toUpperCase() === "NO"
            )
    );

    if (alreadyExists) {
        return [];
    }

    const maxOrder = await tpqcQuestions.max("displayOrder", {
        where: { headingId: question.headingId },
        transaction,
    });
    const isActive =
        question.isActive !== false &&
        normalizeStatus(question.status) !== "INACTIVE";
    const followUp = await tpqcQuestions.create(
        {
            Id: generateId(),
            headingId: question.headingId,
            questionText: String(
                payload.noReasonQuestionText ||
                `${question.questionText} - No reason`
            ).trim(),
            questionType: "TEXT",
            isMandatory: false,
            applicableRole: question.applicableRole,
            displayOrder: Number(maxOrder || 0) + 1,
            status: isActive ? "ACTIVE" : "INACTIVE",
            isActive,
            visibleWhen: [
                {
                    key: question.Id,
                    value: "NO",
                },
            ],
        },
        { transaction }
    );

    await createAuditLog({
        userId,
        action: "CREATE_QUESTION_FOLLOW_UP",
        entityType: "tpqc_questions",
        entityId: followUp.Id,
        newData: followUp.toJSON(),
        req,
        transaction,
    });

    return [followUp.Id];
};

const persistQuestionOrder = async ({
    headingId,
    transaction,
}) => {
    const questions = await tpqcQuestions.findAll({
        where: { headingId },
        transaction,
        lock: transaction.LOCK.UPDATE,
    });
    const orderedQuestions =
        orderQuestionsWithDependents(questions);

    for (const question of orderedQuestions) {
        const existing =
            questions.find(
                (item) => String(item.Id) === String(question.Id)
            );

        if (existing.displayOrder !== question.displayOrder) {
            await existing.update(
                { displayOrder: question.displayOrder },
                { transaction }
            );
        }
    }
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
    const transaction = await db.sequelize.transaction();

    try {
        await verifyAdmin(userId, transaction);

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
                                },
                            ],
                        },
                    ],
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                }
            );

        if (!questionnaire) {
            throw new Error("Questionnaire not found");
        }

        for (const heading of questionnaire.headings || []) {
            for (const question of heading.questions || []) {
                const questionType =
                    normalizeQuestionType(question.questionType);
                if (!["YES_NO", "DROPDOWN"].includes(questionType)) {
                    continue;
                }

                if (questionType === "YES_NO") {
                    await ensureYesNoFollowUps({
                        question,
                        userId,
                        transaction,
                    });
                } else {
                    await ensureDropdownNoReasonFollowUp({
                        question,
                        userId,
                        transaction,
                    });
                }

                if (
                    question.isActive === false ||
                    normalizeStatus(question.status) === "INACTIVE"
                ) {
                    await deactivateDependentQuestions({
                        userId,
                        questionId: question.Id,
                        headingId: heading.Id,
                        transaction,
                    });
                }
            }

            await persistQuestionOrder({
                headingId: heading.Id,
                transaction,
            });
        }

        const result =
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
                    transaction,
                }
            );

        await transaction.commit();
        return result;
    } catch (error) {
        if (!transaction.finished) {
            await transaction.rollback();
        }
        throw error;
    }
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


        const applicableRole = await normalizeApplicableRoleIds(
            payload.applicableRole,
            transaction
        );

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

        const questionDisplayOrder =
            Number(displayOrder);

        if (
            !Number.isInteger(questionDisplayOrder) ||
            questionDisplayOrder < 1
        ) {
            throw new Error(
                "displayOrder must be a positive integer"
            );
        }

        const followUpCount =
            questionType === "YES_NO" &&
            payload.autoFollowUps !== false
                ? 2
                : questionType === "DROPDOWN" &&
                    payload.autoFollowUps !== false &&
                    Array.isArray(payload.options) &&
                    payload.options.some((option) => {
                        const optionValue =
                            typeof option === "string"
                                ? option
                                : option?.optionValue;

                        return String(optionValue || "")
                            .trim()
                            .toUpperCase() === "NO";
                    })
                    ? 1
                    : 0;

        if (
            payload.displayOrder !== undefined &&
            payload.displayOrder !== null
        ) {
            await tpqcQuestions.increment(
                "displayOrder",
                {
                    by: followUpCount + 1,
                    where: {
                        headingId,
                        displayOrder: {
                            [Op.gte]: questionDisplayOrder,
                        },
                    },
                    transaction,
                }
            );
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
                        questionDisplayOrder,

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
                        displayOrder: questionDisplayOrder + 1,
                        status:
                            question.isActive
                                ? "ACTIVE"
                                : "INACTIVE",
                        isActive: question.isActive,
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
                        displayOrder: questionDisplayOrder + 2,
                        status:
                            question.isActive
                                ? "ACTIVE"
                                : "INACTIVE",
                        isActive: question.isActive,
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

                        displayOrder: index + 1,

                        isActive:
                            option.isActive !== false,
                    },
                    {
                        transaction,
                    }
                );
            }

            await ensureDropdownNoReasonFollowUp({
                question,
                userId,
                req,
                transaction,
                payload,
            });
        }

        await persistQuestionOrder({
            headingId,
            transaction,
        });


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

            const applicableRole = await normalizeApplicableRoleIds(
                payload.applicableRole,
                transaction
            );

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

        const resultingType =
            updateData.questionType ||
            question.questionType;

        if (resultingType === "YES_NO") {
            const followUpIds =
                await ensureYesNoFollowUps({
                    question,
                    userId,
                    req,
                    transaction,
                    payload,
                });

            if (followUpIds.length > 0) {
                await persistQuestionOrder({
                    headingId: question.headingId,
                    transaction,
                });
            }
        }

        if (updateData.isActive === false) {
            await deactivateDependentQuestions({
                userId,
                questionId: question.Id,
                headingId: question.headingId,
                req,
                transaction,
            });
        } else if (updateData.isActive === true) {
            await activateDependentQuestions({
                userId,
                questionId: question.Id,
                headingId: question.headingId,
                req,
                transaction,
            });
        }


        /*
        |--------------------------------------------------------------------------
        | Replace dropdown options when options are supplied
        |--------------------------------------------------------------------------
        */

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

        if (resultingType === "DROPDOWN") {
            const followUpIds =
                await ensureDropdownNoReasonFollowUp({
                    question,
                    userId,
                    req,
                    transaction,
                    payload,
                });

            if (followUpIds.length > 0) {
                await persistQuestionOrder({
                    headingId: question.headingId,
                    transaction,
                });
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

const bulkUpdateQuestions = async ({
    userId,
    questionnaireId,
    questionUpdates,
    req,
}) => {
    const transaction = await db.sequelize.transaction();

    try {
        await verifyAdmin(userId, transaction);

        if (
            !Array.isArray(questionUpdates) ||
            questionUpdates.length === 0
        ) {
            throw new Error(
                "questions must be a non-empty array"
            );
        }

        if (
            questionUpdates.some(
                (item) =>
                    !item ||
                    typeof item !== "object" ||
                    Array.isArray(item)
            )
        ) {
            throw new Error(
                "Each questions item must be an object"
            );
        }

        const existingUpdates = questionUpdates.filter(
            (item) => item.isNew !== true && item.questionId
        );
        const newQuestions = questionUpdates.filter(
            (item) => item.isNew === true || !item.questionId
        );
        const questionIds = existingUpdates.map(
            (item) => String(item.questionId).trim()
        );

        if (questionIds.some((id) => !id)) {
            throw new Error("Every existing question requires a questionId");
        }

        if (new Set(questionIds).size !== questionIds.length) {
            throw new Error("Duplicate questionId values are not allowed");
        }

        if (
            newQuestions.some(
                (item) => !String(item.headingId || "").trim()
            )
        ) {
            throw new Error(
                "Every new question requires a headingId"
            );
        }

        const questionnaire =
            await tpqcQuestionnaires.findByPk(
                questionnaireId,
                { transaction }
            );

        if (!questionnaire) {
            throw new Error("Questionnaire not found");
        }

        assertQuestionnaireQuestionsEditable(questionnaire);

        const questions =
            await tpqcQuestions.findAll({
                where: {
                    Id: { [Op.in]: questionIds },
                },
                include: [
                    {
                        model: tpqcMainHeadings,
                        as: "heading",
                        required: true,
                        where: { questionnaireId },
                    },
                ],
                transaction,
                lock: transaction.LOCK.UPDATE,
            });

        if (questions.length !== questionIds.length) {
            throw new Error(
                "One or more questions do not belong to this questionnaire"
            );
        }

        const allowedTypes = [
            "TEXT",
            "INTEGER",
            "YES_NO",
            "DROPDOWN",
            "DATE",
            "IMAGE",
        ];
        const questionsById = new Map(
            questions.map((question) => [
                String(question.Id),
                question,
            ])
        );
        const deactivatedQuestionIds = [];
        const cascadedQuestionIds = [];
        const addedQuestionIds = [];

        const headingIds = [
            ...new Set(
                newQuestions.map((item) =>
                    String(item.headingId).trim()
                )
            ),
        ];
        const headings = headingIds.length
            ? await tpqcMainHeadings.findAll({
                where: {
                    Id: { [Op.in]: headingIds },
                    questionnaireId,
                },
                transaction,
                lock: transaction.LOCK.UPDATE,
            })
            : [];
        const headingsById = new Map(
            headings.map((heading) => [
                String(heading.Id),
                heading,
            ])
        );

        if (headings.length !== headingIds.length) {
            throw new Error(
                "One or more new questions reference a heading outside this questionnaire"
            );
        }

        const nextOrderByHeading = new Map();

        for (const item of newQuestions) {
            const headingId = String(item.headingId).trim();
            const questionText =
                String(item.questionText || "").trim();
            const questionType =
                normalizeQuestionType(item.questionType);
            const applicableRole = await normalizeApplicableRoleIds(
                item.applicableRole,
                transaction
            );
            const isActive = item.isActive !== false &&
                normalizeStatus(item.status) !== "INACTIVE";

            if (!questionText) {
                throw new Error(
                    "questionText is required for each new question"
                );
            }

            if (!allowedTypes.includes(questionType)) {
                throw new Error(
                    `Invalid questionType for new question "${questionText}"`
                );
            }

            if (
                questionType === "DROPDOWN" &&
                (
                    !Array.isArray(item.options) ||
                    item.options.length === 0
                )
            ) {
                throw new Error(
                    `Dropdown question "${questionText}" requires at least one option`
                );
            }

            let displayOrder =
                nextOrderByHeading.get(headingId);

            if (displayOrder === undefined) {
                const maxOrder =
                    await tpqcQuestions.max("displayOrder", {
                        where: { headingId },
                        transaction,
                    });
                displayOrder = Number(maxOrder || 0) + 1;
            }

            const newQuestionId = generateId();
            const createdQuestion =
                await tpqcQuestions.create(
                    {
                        Id: newQuestionId,
                        headingId,
                        questionText,
                        questionType,
                        isMandatory: Boolean(item.isMandatory),
                        applicableRole,
                        displayOrder,
                        status: isActive ? "ACTIVE" : "INACTIVE",
                        isActive,
                        visibleWhen: item.visibleWhen ?? null,
                    },
                    { transaction }
                );

                addedQuestionIds.push(newQuestionId);
                nextOrderByHeading.set(
                    headingId,
                    displayOrder + 1
            );

            if (
                questionType === "YES_NO" &&
                item.autoFollowUps !== false
            ) {
                const reasonQuestion =
                    await tpqcQuestions.create(
                        {
                            Id: generateId(),
                            headingId,
                            questionText: String(
                                item.noReasonQuestionText ||
                                `${questionText} - No reason`
                            ).trim(),
                            questionType: "TEXT",
                            isMandatory: false,
                            applicableRole,
                            displayOrder: displayOrder + 1,
                            status: isActive ? "ACTIVE" : "INACTIVE",
                            isActive,
                            visibleWhen: [
                                {
                                    key: createdQuestion.Id,
                                    value: "NO",
                                },
                            ],
                        },
                        { transaction }
                    );
                const imageQuestion =
                    await tpqcQuestions.create(
                        {
                            Id: generateId(),
                            headingId,
                            questionText: String(
                                item.yesImageQuestionText ||
                                `${questionText} - Image`
                            ).trim(),
                            questionType: "IMAGE",
                            isMandatory: false,
                            applicableRole,
                            displayOrder: displayOrder + 2,
                            status: isActive ? "ACTIVE" : "INACTIVE",
                            isActive,
                            visibleWhen: [
                                {
                                    key: createdQuestion.Id,
                                    value: "YES",
                                },
                            ],
                        },
                        { transaction }
                    );

                addedQuestionIds.push(
                    reasonQuestion.Id,
                    imageQuestion.Id
                );
                nextOrderByHeading.set(
                    headingId,
                    displayOrder + 3
                );
            }

            if (questionType === "DROPDOWN") {
                for (
                    let index = 0;
                    index < item.options.length;
                    index++
                ) {
                    let option = item.options[index];

                    if (typeof option === "string") {
                        option = { optionValue: option };
                    } else if (
                        !option ||
                        typeof option !== "object" ||
                        Array.isArray(option)
                    ) {
                        throw new Error(
                            `Invalid dropdown option for question "${questionText}"`
                        );
                    }

                    const optionValue =
                        String(option.optionValue || "").trim();

                    if (!optionValue) {
                        throw new Error(
                            `Dropdown option cannot be empty for question "${questionText}"`
                        );
                    }

                    await tpqcQuestionOptions.create(
                        {
                            Id: generateId(),
                            questionId: createdQuestion.Id,
                            optionValue,
                            displayOrder: index + 1,
                            isActive: option.isActive !== false,
                        },
                        { transaction }
                    );
                }

                const followUpIds =
                    await ensureDropdownNoReasonFollowUp({
                        question: createdQuestion,
                        userId,
                        req,
                        transaction,
                        payload: item,
                    });
                addedQuestionIds.push(...followUpIds);
            }

            await createAuditLog({
                userId,
                action: "CREATE_QUESTION",
                entityType: "tpqc_questions",
                entityId: createdQuestion.Id,
                newData: createdQuestion.toJSON(),
                req,
                transaction,
            });
        }

        for (const item of existingUpdates) {
            const question = questionsById.get(
                String(item.questionId)
            );
            const oldData = question.toJSON();
            const updateData = {};

            if (item.questionText !== undefined) {
                const questionText =
                    String(item.questionText).trim();

                if (!questionText) {
                    throw new Error(
                        `questionText cannot be empty for question ${question.Id}`
                    );
                }

                updateData.questionText = questionText;
            }

            if (item.questionType !== undefined) {
                const questionType =
                    normalizeQuestionType(item.questionType);

                if (!allowedTypes.includes(questionType)) {
                    throw new Error(
                        `Invalid questionType for question ${question.Id}`
                    );
                }

                updateData.questionType = questionType;
            }

            if (item.isMandatory !== undefined) {
                updateData.isMandatory =
                    Boolean(item.isMandatory);
            }

            if (item.applicableRole !== undefined) {
                const applicableRole = await normalizeApplicableRoleIds(
                    item.applicableRole,
                    transaction
                );

                updateData.applicableRole = applicableRole;
            }

            if (item.displayOrder !== undefined) {
                const displayOrder = Number(item.displayOrder);

                if (
                    !Number.isInteger(displayOrder) ||
                    displayOrder < 1
                ) {
                    throw new Error(
                        `displayOrder must be a positive integer for question ${question.Id}`
                    );
                }

                updateData.displayOrder = displayOrder;
            }

            if (item.status !== undefined) {
                const status = normalizeStatus(item.status);

                if (!["ACTIVE", "INACTIVE"].includes(status)) {
                    throw new Error(
                        `Invalid question status for question ${question.Id}`
                    );
                }

                updateData.status = status;
                if (item.isActive === undefined) {
                    updateData.isActive = status === "ACTIVE";
                }
            }

            if (item.isActive !== undefined) {
                updateData.isActive = Boolean(item.isActive);
                updateData.status =
                    updateData.isActive ? "ACTIVE" : "INACTIVE";
            }

            if (item.visibleWhen !== undefined) {
                if (
                    item.visibleWhen !== null &&
                    !Array.isArray(item.visibleWhen)
                ) {
                    throw new Error(
                        `visibleWhen must be an array or null for question ${question.Id}`
                    );
                }

                updateData.visibleWhen = item.visibleWhen;
            }

            const resultingType =
                updateData.questionType || question.questionType;

            if (
                item.options !== undefined &&
                resultingType === "DROPDOWN" &&
                (
                    !Array.isArray(item.options) ||
                    item.options.length === 0
                )
            ) {
                throw new Error(
                    `Dropdown question ${question.Id} requires at least one option`
                );
            }

            await question.update(updateData, { transaction });

            if (resultingType === "YES_NO") {
                const followUpIds =
                    await ensureYesNoFollowUps({
                        question,
                        userId,
                        req,
                        transaction,
                        payload: item,
                    });

                addedQuestionIds.push(...followUpIds);
            }

            if (updateData.isActive === true) {
                await activateDependentQuestions({
                    userId,
                    questionId: question.Id,
                    headingId: question.headingId,
                    req,
                    transaction,
                });
            }

            if (
                resultingType === "DROPDOWN" &&
                item.options !== undefined
            ) {
                await tpqcQuestionOptions.update(
                    { isActive: false },
                    {
                        where: { questionId: question.Id },
                        transaction,
                    }
                );

                for (
                    let index = 0;
                    index < item.options.length;
                    index++
                ) {
                    let option = item.options[index];

                    if (typeof option === "string") {
                        option = { optionValue: option };
                    } else if (
                        !option ||
                        typeof option !== "object" ||
                        Array.isArray(option)
                    ) {
                        throw new Error(
                            `Invalid dropdown option for question ${question.Id}`
                        );
                    }

                    const optionValue =
                        String(option?.optionValue || "").trim();

                    if (!optionValue) {
                        throw new Error(
                            `Dropdown option cannot be empty for question ${question.Id}`
                        );
                    }

                    let existing = null;
                    if (option.Id) {
                        existing =
                            await tpqcQuestionOptions.findOne({
                                where: {
                                    Id: option.Id,
                                    questionId: question.Id,
                                },
                                transaction,
                            });
                    }

                    if (existing) {
                        await existing.update(
                            {
                                optionValue,
                                displayOrder: index + 1,
                                isActive: option.isActive !== false,
                            },
                            { transaction }
                        );
                    } else {
                        await tpqcQuestionOptions.create(
                            {
                                Id: generateId(),
                                questionId: question.Id,
                                optionValue,
                                displayOrder: index + 1,
                                isActive: option.isActive !== false,
                            },
                            { transaction }
                        );
                    }
                }
            } else if (
                updateData.isActive === true &&
                resultingType === "DROPDOWN"
            ) {
                const activeOption =
                    await tpqcQuestionOptions.findOne({
                        where: {
                            questionId: question.Id,
                            isActive: true,
                        },
                        transaction,
                    });

                if (!activeOption) {
                    const optionCount =
                        await tpqcQuestionOptions.count({
                            where: { questionId: question.Id },
                            transaction,
                        });

                    if (!optionCount) {
                        throw new Error(
                            `Dropdown question ${question.Id} has no options to activate`
                        );
                    }

                    await tpqcQuestionOptions.update(
                        { isActive: true },
                        {
                            where: { questionId: question.Id },
                            transaction,
                        }
                    );
                }
            }

            if (resultingType === "DROPDOWN") {
                const followUpIds =
                    await ensureDropdownNoReasonFollowUp({
                        question,
                        userId,
                        req,
                        transaction,
                        payload: item,
                    });
                addedQuestionIds.push(...followUpIds);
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

            if (updateData.isActive === false) {
                deactivatedQuestionIds.push(String(question.Id));
            }
        }

        if (deactivatedQuestionIds.length > 0) {
            const questionnaireHeadings =
                await tpqcMainHeadings.findAll({
                    where: { questionnaireId },
                    attributes: ["Id"],
                    transaction,
                });
            const headingIds =
                questionnaireHeadings.map((heading) => heading.Id);
            const dependentQuestions =
                await tpqcQuestions.findAll({
                    where: {
                        headingId: { [Op.in]: headingIds },
                    },
                    transaction,
                    lock: transaction.LOCK.UPDATE,
                });
            const dependentsByController = new Map();

            for (const dependentQuestion of dependentQuestions) {
                const conditions =
                    Array.isArray(dependentQuestion.visibleWhen)
                        ? dependentQuestion.visibleWhen
                        : [];

                for (const condition of conditions) {
                    if (!condition?.key) {
                        continue;
                    }

                    const controllerId = String(condition.key);
                    const dependents =
                        dependentsByController.get(controllerId) || [];

                    dependents.push(dependentQuestion);
                    dependentsByController.set(
                        controllerId,
                        dependents
                    );
                }
            }

            const pendingControllerIds = [
                ...deactivatedQuestionIds,
            ];
            const visitedQuestionIds = new Set(
                deactivatedQuestionIds
            );

            while (pendingControllerIds.length > 0) {
                const controllerId =
                    pendingControllerIds.shift();

                for (
                    const dependentQuestion of
                    dependentsByController.get(controllerId) || []
                ) {
                    const dependentId =
                        String(dependentQuestion.Id);

                    if (visitedQuestionIds.has(dependentId)) {
                        continue;
                    }

                    visitedQuestionIds.add(dependentId);
                    pendingControllerIds.push(dependentId);

                    if (
                        dependentQuestion.isActive === false &&
                        normalizeStatus(dependentQuestion.status) ===
                            "INACTIVE"
                    ) {
                        continue;
                    }

                    const oldData =
                        dependentQuestion.toJSON();

                    await dependentQuestion.update(
                        {
                            isActive: false,
                            status: "INACTIVE",
                        },
                        { transaction }
                    );
                    cascadedQuestionIds.push(dependentId);

                    await createAuditLog({
                        userId,
                        action: "DEACTIVATE_DEPENDENT_QUESTION",
                        entityType: "tpqc_questions",
                        entityId: dependentQuestion.Id,
                        oldData,
                        newData: dependentQuestion.toJSON(),
                        req,
                        transaction,
                    });
                }
            }
        }

        const questionnaireHeadingsForOrder =
            await tpqcMainHeadings.findAll({
                where: { questionnaireId },
                attributes: ["Id"],
                transaction,
            });

        for (const heading of questionnaireHeadingsForOrder) {
            await persistQuestionOrder({
                headingId: heading.Id,
                transaction,
            });
        }

        const changedQuestionIds = [
            ...new Set([
                ...questionIds,
                ...cascadedQuestionIds,
                ...addedQuestionIds,
            ]),
        ];
        const changedQuestions =
            await tpqcQuestions.findAll({
                where: {
                    Id: { [Op.in]: changedQuestionIds },
                },
                include: [
                    {
                        model: tpqcQuestionOptions,
                        as: "options",
                        required: false,
                        separate: true,
                        order: [["displayOrder", "ASC"]],
                    },
                ],
                transaction,
            });
        const changedQuestionsById = new Map(
            changedQuestions.map((question) => [
                String(question.Id),
                question,
            ])
        );

        await transaction.commit();
        return changedQuestionIds
            .map((id) => changedQuestionsById.get(String(id)))
            .filter(Boolean);
    } catch (error) {
        if (!transaction.finished) {
            await transaction.rollback();
        }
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

        await deactivateDependentQuestions({
            userId,
            questionId: question.Id,
            headingId: question.headingId,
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

        if (
            option.isActive &&
            optionValue.toUpperCase() === "NO"
        ) {
            const followUpIds =
                await ensureDropdownNoReasonFollowUp({
                    question,
                    userId,
                    req,
                    transaction,
                });
            if (followUpIds.length > 0) {
                await persistQuestionOrder({
                    headingId: question.headingId,
                    transaction,
                });
            }
        }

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

        const resultingOptionValue =
            updateData.optionValue ?? option.optionValue;
        if (
            option.isActive &&
            String(resultingOptionValue).trim().toUpperCase() === "NO"
        ) {
            const followUpIds =
                await ensureDropdownNoReasonFollowUp({
                    question,
                    userId,
                    req,
                    transaction,
                });
            if (followUpIds.length > 0) {
                await persistQuestionOrder({
                    headingId: question.headingId,
                    transaction,
                });
            }
        }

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
    bulkUpdateQuestions,
    deleteQuestion,
    reorderQuestions,

    addOption,
    updateOption,
    deleteOption,
    reorderOptions,
};