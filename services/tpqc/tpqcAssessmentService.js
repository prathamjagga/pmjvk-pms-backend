"use strict";



const db = require("../../models");
const { Op } = require("sequelize");
const { createError } = require("../../utils/tpqcResponse");

const generateId = () =>
    require("../../utils/generateUniqueId").genrateUUI();

const toPublicUploadUrl = (filePath, requestBaseUrl) => {
    if (typeof filePath !== "string" || !filePath) {
        return filePath ?? null;
    }

    if (/^https?:\/\//i.test(filePath)) {
        return filePath;
    }

    const baseUrl = (
        requestBaseUrl ||
        process.env.APP_BASE_URL ||
        `http://localhost:${process.env.PORT || 3000}`
    ).replace(/\/$/, "");

    return `${baseUrl}${filePath.startsWith("/") ? "" : "/"}${filePath}`;
};

const {

    getCurrentUserContext,

    isQuestionApplicableToUser,

} = require("./tpqcRoleService");
/*
 * Check whether the logged-in user has the project
 * assigned through the existing userProjects table.
 */
const assertProjectAccess = async (
    userId,
    projectId,
    transaction = null,
    unitId = null
) => {

    const unitDetails = unitId
        ? []
        : await db.projectUnitDetails.findAll({
            where: {
                projectId,
            },
            attributes: ["Id"],
            transaction,
        });

    const assignedProjectIds = unitId
        ? [unitId, projectId]
        : [projectId, ...unitDetails.map((unit) => unit.Id)];

    const assignment = await db.userProjects.findOne({
        where: {
            userId,
            projectId: {
                [Op.in]: assignedProjectIds,
            },
            isActive: true,
        },

        transaction,

    });



    if (!assignment) {

        throw createError(

            "You are not authorized to access this project",

            403

        );

    }



    return assignment;

};



/*

 * Project lookup.

 *

 * Public users may provide projectUniqueId such as:

 * AMUED20200001/1

 *

 * Internally we always work with projects.Id.

 */

const findProject = async (

    projectIdentifier,

    transaction = null

) => {

    if (!projectIdentifier) {

        throw createError("projectId is required");

    }



    let project = await db.projects.findByPk(

        projectIdentifier,

        {

            transaction,

        }

    );



    if (!project) {

        project = await db.projects.findOne({

            where: {

                projectUniqueId: projectIdentifier,

            },

            transaction,

        });

    }

    if (!project) {
        const unit = await findProjectUnit(projectIdentifier, transaction);
        project = unit?.project || null;
    }



    if (!project) {

        throw createError("Project not found", 404);

    }



    return project;

};

const findProjectUnit = async (
    unitIdentifier,
    transaction = null
) => {
    if (!unitIdentifier) {
        return null;
    }

    let unit = await db.projectUnitDetails.findByPk(unitIdentifier, {
        transaction,
    });

    if (!unit) {
        unit = await db.projectUnitDetails.findOne({
            where: { unitId: unitIdentifier },
            transaction,
        });
    }

    if (!unit) {
        return null;
    }

    const project = await db.projects.findByPk(unit.projectId, {
        transaction,
    });

    if (!project) {
        throw createError("Parent project for unit was not found", 404);
    }

    return { unit, project };
};

const resolveProjectTarget = async (
    identifier,
    transaction = null
) => {
    const unitTarget = await findProjectUnit(identifier, transaction);
    if (unitTarget) {
        return unitTarget;
    }

    return {
        project: await findProject(identifier, transaction),
        unit: null,
    };
};



const getPublishedQuestionnaireForProject = async (

    projectMapping,

    transaction = null

) => {

    const sectorId = projectMapping?.sectorId;
    const projectTypeId = projectMapping?.projectTypeId;
    const archetypeId =
        projectMapping?.archetypeId ||
        projectMapping?.projectSubTypeId;

    if (!sectorId || !projectTypeId) {
        throw createError(
            "Project is missing sectorId or projectTypeId mapping",
            400
        );
    }

    const findPublishedQuestionnaire = (where) =>
        db.tpqcQuestionnaires.findOne({
            where: {
                ...where,
                status: "PUBLISHED",
            },
            order: [
                ["version", "DESC"],
                ["publishedAt", "DESC"],
            ],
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
                {
                    model: db.tpqcMainHeadings,
                    as: "headings",
                    where: {
                        isActive: true,
                    },
                    required: false,
                    include: [
                        {
                            model: db.tpqcQuestions,
                            as: "questions",
                            where: {
                                isActive: true,
                                status: "ACTIVE",
                            },
                            required: false,
                            include: [
                                {
                                    model: db.tpqcQuestionOptions,
                                    as: "options",
                                    where: {
                                        isActive: true,
                                    },
                                    required: false,
                                },
                            ],
                        },
                    ],
                },
            ],
            transaction,
        });

    const questionnaire = await findPublishedQuestionnaire({
        sectorId,
        projectTypeId,
        archetypeId: archetypeId || null,
    });

    if (!questionnaire) {
        throw createError(
            "No published TPQC questionnaire is mapped to this sector",
            404
        );
    }

    return questionnaire;
};



const filterQuestionnaireForRole = (

    questionnaire,

    userContext

) => {

    const plain =

        typeof questionnaire.toJSON === "function"

            ? questionnaire.toJSON()

            : questionnaire;



    plain.headings = (plain.headings || [])

        .map((heading) => {
            const yesNoDropdownIds = new Set(
                (heading.questions || [])
                    .filter(
                        (question) =>
                            question.questionType === "DROPDOWN" &&
                            (question.options || []).some((option) =>
                                ["YES", "NO"].includes(
                                    String(option.optionValue || "")
                                        .trim()
                                        .toUpperCase()
                                )
                            )
                    )
                    .map((question) => String(question.Id))
            );

            heading.questions = (heading.questions || []).filter(
                (question) => {
                    const hasDropdownYesNoFollowUp =
                        ["TEXT", "IMAGE"].includes(question.questionType) &&
                        Array.isArray(question.visibleWhen) &&
                        question.visibleWhen.some(
                            (condition) =>
                                yesNoDropdownIds.has(String(condition?.key)) &&
                                ["YES", "NO"].includes(
                                    String(condition?.value || "")
                                        .trim()
                                        .toUpperCase()
                                )
                        );

                    return (
                        !hasDropdownYesNoFollowUp &&
                        isQuestionApplicableToUser(
                            question.applicableRole,
                            userContext
                        )
                    );
                }
            );



            return heading;

        })

        .filter(

            (heading) =>

                Array.isArray(heading.questions) &&

                heading.questions.length > 0

        );



    return plain;

};



const getProjectQuestionnaire = async (

    projectIdentifier,

    userId

) => {

    const context = await getCurrentUserContext(userId);

    const { project, unit } = await resolveProjectTarget(projectIdentifier);



    await assertProjectAccess(

        userId,

        project.Id,
        null,
        unit?.Id || null

    );



    const questionnaire =

        await getPublishedQuestionnaireForProject(project);



    const filtered =

        filterQuestionnaireForRole(

            questionnaire,

            context

        );



    return {

        project: {

            Id: project.Id,

            projectUniqueId: project.projectUniqueId,

            projectName: project.projectName,

            sectorId: project.sectorId,

            projectTypeId: project.projectTypeId,

            projectSubTypeId: project.projectSubTypeId,

            unitCost: project.unit_cost,

            unitId: unit?.Id || null,

        },



        user: {

            userId: context.userId,

            roleId: context.roleId,

            roleName: context.roleName,

            applicationRole: context.applicationRole,

        },



        questionnaire: filtered,

    };

};



const getMyProjects = async (userId) => {

    const context = await getCurrentUserContext(userId);



    const assignments = await db.userProjects.findAll({

        where: {

            userId,

            isActive: true,

        },



        include: [

            {

                model: db.projects,
                as: "projects",
                required: false,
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
                        as: "projectSubType",
                        attributes: ["Id", "name", "label"],
                    },
                ],
            },

            {
                model: db.projectUnitDetails,

                as: "unitDetails",

                required: false,

                include: [

                    {

                        model: db.projects,

                        as: "project",

                        required: false,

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
                                as: "projectSubType",
                                attributes: ["Id", "name", "label"],
                            },
                        ],

                    },

                ],

            },

        ],



        order: [["createdAt", "DESC"]],

    });



    return {

        role: {

            roleId: context.roleId,

            roleName: context.roleName,

            applicationRole: context.applicationRole,

        },



        projects: assignments.map((assignment) => {
            const project =
                assignment.unitDetails?.project ||
                assignment.projects;
            const unit = assignment.unitDetails || null;

            return {

                projectId: project?.Id || assignment.projectId,

                unitId: unit?.Id || null,

                unitCode: unit?.unitCode || unit?.unitId || null,

                unitName: unit?.titleOrProjectName || null,

                projectUniqueId: project?.projectUniqueId || null,

                projectName: project?.projectName || null,



                sector: project?.sector || null,

                projectType: project?.projectType || null,

                archetype: project?.projectSubType || null,

                unitCost: project?.unit_cost ?? null,

            };

        }),

    };

};


const formatQuestionsForDeveloperApi = (
    questionnaire,
    responses = [],
    requestBaseUrl
) => {

    const responseMap = new Map(
        responses.map((item) => [
            String(item.questionId),
            item,
        ])
    );

    const data = [];

    let displayOrder = 1;

    for (
        const heading of questionnaire.headings || []
    ) {

        /*
        |--------------------------------------------------------------------------
        | Heading as a UI item
        |--------------------------------------------------------------------------
        */

        data.push({
            questionId:
                `heading_${heading.Id}`,

            questionText:
                heading.headingName,

            questionType:
                "HEADING",

            isMandatory:
                false,

            applicableRole:
                null,

            answer:
                null,

            displayOrder:
                displayOrder++,

            maxLength:
                null,

            dateFormat:
                null,

            visibleWhen:
                null,
        });


        /*
        |--------------------------------------------------------------------------
        | Questions under heading
        |--------------------------------------------------------------------------
        */

        for (
            const question of
            heading.questions || []
        ) {

            const savedResponse =
                responseMap.get(
                    String(question.Id)
                );


            let answer = null;

            if (savedResponse) {

                switch (
                question.questionType
                ) {

                    case "YES_NO":

                        answer =
                            savedResponse.responseBoolean === null
                                ? null
                                : savedResponse.responseBoolean
                                    ? "YES"
                                    : "NO";

                        break;


                    case "INTEGER":

                        answer =
                            savedResponse.responseInteger;

                        break;


                    case "TEXT":
                    case "DATE":

                        answer =
                            savedResponse.responseText;

                        break;


                    case "IMAGE":

                        answer = toPublicUploadUrl(
                            savedResponse.proof?.path ??
                            savedResponse.proof ??
                            null,
                            requestBaseUrl
                        );

                        break;


                    case "DROPDOWN":

                        answer =
                            savedResponse.selectedOptionId
                                ? (
                                    question.options || []
                                ).find(
                                    (option) =>
                                        String(
                                            option.Id
                                        ) ===
                                        String(
                                            savedResponse.selectedOptionId
                                        )
                                )?.optionValue || null
                                : null;

                        break;


                    default:

                        answer = null;
                }
            }

            const orderedOptions =
                (question.options || [])
                    .map((option, index) => ({
                        option,
                        index,
                    }))
                    .sort(
                        (left, right) =>
                            Number(left.option.displayOrder || 0) -
                                Number(right.option.displayOrder || 0) ||
                            left.index - right.index
                    );

            data.push({

                questionId:
                    question.Id,

                questionText:
                    question.questionText,

                questionType:
                    question.questionType,

                isMandatory:
                    Boolean(
                        question.isMandatory
                    ),

                applicableRole:
                    question.applicableRole,

                answer,

                displayOrder:
                    displayOrder++,

                maxLength:
                    question.maxLength ??
                    null,

                dateFormat:
                    question.dateFormat ??
                    null,

                visibleWhen:
                    question.visibleWhen ??
                    null,

                ...(question.questionType ===
                    "DROPDOWN"
                    ? {
                        option:
                            orderedOptions.map(
                                ({ option }, index) => ({
                                    optionId:
                                        option.Id,

                                    optionValue:
                                        option.optionValue,

                                    displayOrder: index + 1,
                                })
                            ),
                    }
                    : {}),
            });
        }
    }


    return data;
};


const getProjectQuestionMapping = (project) => {
    const sectorId = project?.sectorId;
    const projectTypeId = project?.projectTypeId;
    const archetypeId =
        project?.projectSubTypeId || project?.archetypeId;

    if (!sectorId) {
        throw createError(
            "Project is missing sectorId mapping",
            400
        );
    }

    return {
        sectorId,
        projectTypeId,
        archetypeId,
    };
};

const getProjectQuestionsByProjectId = async (
    projectIdentifier,
    userId,
    requestBaseUrl
) => {
    const context = await getCurrentUserContext(userId);
    const { project, unit } = await resolveProjectTarget(projectIdentifier);

    await assertProjectAccess(userId, project.Id, null, unit?.Id || null);

    const mapping = getProjectQuestionMapping(project);
    const questionnaire = await getPublishedQuestionnaireForProject(mapping);
    const latestSubmittedAssessment = await db.tpqcAssessments.findOne({
        where: {
            projectId: project.Id,
            unitId: unit?.Id || null,
            questionnaireId: questionnaire.Id,
            userId,
            status: "SUBMITTED",
        },
        attributes: ["Id"],
        order: [
            ["submittedAt", "DESC"],
            ["createdAt", "DESC"],
        ],
    });
    const responses = latestSubmittedAssessment
        ? await db.tpqcAssessmentResponses.findAll({
            where: {
                assessmentId: latestSubmittedAssessment.Id,
            },
        })
        : [];

    return formatQuestionsForDeveloperApi(
        filterQuestionnaireForRole(
            questionnaire,
            context
        ),
        responses,
        requestBaseUrl
    );
};

const getProjectQuestions = async (
    mapping,
    userId,
    requestBaseUrl
) => {

    const context =
        await getCurrentUserContext(userId);

    const {
        sectorId,
        projectTypeId,
        archetypeId,
    } = mapping || {};

    let questionnaires;

    if (sectorId && projectTypeId && archetypeId) {
        questionnaires = [
            await getPublishedQuestionnaireForProject({
                sectorId,
                projectTypeId,
                archetypeId,
            }),
        ];
    } else if (!sectorId && !projectTypeId && !archetypeId) {
        questionnaires = await db.tpqcQuestionnaires.findAll({
            where: {
                status: "PUBLISHED",
            },
            order: [
                ["version", "DESC"],
                ["publishedAt", "DESC"],
            ],
            include: [
                {
                    model: db.tpqcMainHeadings,
                    as: "headings",
                    where: { isActive: true },
                    required: false,
                    include: [
                        {
                            model: db.tpqcQuestions,
                            as: "questions",
                            where: {
                                isActive: true,
                                status: "ACTIVE",
                            },
                            required: false,
                            include: [
                                {
                                    model: db.tpqcQuestionOptions,
                                    as: "options",
                                    where: { isActive: true },
                                    required: false,
                                },
                            ],
                        },
                    ],
                },
            ],
        });
    } else {
        throw createError(
            "Provide all mapping IDs or omit them for temporary all-question mode"
        );
    }

    return questionnaires.flatMap((questionnaire) =>
        formatQuestionsForDeveloperApi(
            filterQuestionnaireForRole(
                questionnaire,
                context
            ),
            [],
            requestBaseUrl
        )
    );
};


const saveDeveloperQuestionnaire = async (
    payload,
    userId
) => {

    const {
        projectId,
        unitId,
        assetId,
        assessment,
    } = payload || {};


    const projectIdentifier = unitId || projectId;
    if (!projectIdentifier) {
        throw createError(
            "unitId is required"
        );
    }


    if (!Array.isArray(assessment)) {
        throw createError(
            "assessment must be an array"
        );
    }


    const { project, unit } =
        await resolveProjectTarget(projectIdentifier);


    await assertProjectAccess(
        userId,
        project.Id,
        null,
        unit?.Id || null
    );


    const questionnaire =
        await getPublishedQuestionnaireForProject(
            project
        );


    let currentAssessment =
        await db.tpqcAssessments.findOne({
            where: {
                projectId: project.Id,
                unitId: unit?.Id || null,
                questionnaireId:
                    questionnaire.Id,
                userId,
                status: "DRAFT",
            },

            order: [
                ["createdAt", "DESC"],
            ],
        });


    if (!currentAssessment) {

        const context =
            await getCurrentUserContext(
                userId
            );


        currentAssessment =
            await db.tpqcAssessments.create({

                Id: generateId(),

                projectId:
                    project.Id,

                unitId:
                    unit?.Id || null,

                questionnaireId:
                    questionnaire.Id,

                userId,

                role:
                    String(
                        context.applicationRole || ""
                    )
                        .trim()
                        .toUpperCase(),

                assessmentDate:
                    new Date(),

                status:
                    "DRAFT",

                lastSyncedAt:
                    new Date(),

            });
    }


    const responses = assessment.map(
        (item) => {

            return {
                questionId:
                    item.questionId,

                response:
                    item.answer,

                noReason:
                    item.noReason ??
                    null,

                proof:
                    item.proof ??
                    item.proofs ??
                    null,

                selectedOptionId:
                    item.selectedOptionId ??
                    null,
            };
        }
    );


    const result =
        await saveResponses(
            currentAssessment.Id,
            {
                responses,
            },
            userId
        );


    return {
        projectId:
            project.Id,

        unitId:
            unit?.Id || null,

        assetId:
            assetId ?? null,

        assessmentId:
            currentAssessment.Id,

        status:
            currentAssessment.status || "DRAFT",

        result,
    };
};


const createAssessment = async (

    payload,

    userId

) => {

    const transaction =

        await db.sequelize.transaction();



    try {

        const context =
            await getCurrentUserContext(
                userId,
                transaction
            );

        const {

            projectId,
            unitId,

            questionnaireId,

            assessmentDate,

            clientReferenceId,

        } = payload || {};



        const projectIdentifier = unitId || projectId;
        if (!projectIdentifier) {

            throw createError("unitId is required");

        }



        if (!assessmentDate) {

            throw createError(

                "assessmentDate is required"

            );

        }



        const { project, unit } = await resolveProjectTarget(

            projectIdentifier,

            transaction

        );



        await assertProjectAccess(

            userId,

            project.Id,
            transaction,
            unit?.Id || null

        );



        /*
         
         * If questionnaireId is supplied, it must still belong to this
         
         * project. This prevents a user from creating an assessment for
         
         * Project A using a questionnaire mapped to Project B.
         
         *
         
         * Project mapping:
         
         * project.sectorId       = questionnaire.sectorId
         
         * project.projectTypeId  = questionnaire.projectTypeId
         
         * project.projectSubTypeId = questionnaire.archetypeId
         
         */

        let questionnaire;



        questionnaire = await getPublishedQuestionnaireForProject(
            project,
            transaction
        );

        if (
            questionnaireId &&
            String(questionnaire.Id) !== String(questionnaireId)
        ) {
            questionnaire = null;
        }



        if (!questionnaire) {

            throw createError(

                "Questionnaire not found",

                404

            );

        }



        if (questionnaire.status !== "PUBLISHED") {

            throw createError(

                "Only a published questionnaire can be used"

            );

        }



        /*
         
         * Prevent a draft duplicate for same user/project/questionnaire.
         
         */

        const existing =

            await db.tpqcAssessments.findOne({

                where: {

                    projectId: project.Id,
                    unitId: unit?.Id || null,
                    questionnaireId: questionnaire.Id,

                    userId,

                    status: "DRAFT",

                },

                transaction,

            });



        if (existing) {

            await transaction.commit();



            return getAssessmentById(

                existing.Id,

                userId

            );

        }



        const applicationRole =

            String(context.applicationRole || "")

                .trim()

                .toUpperCase();



        if (!applicationRole) {

            throw createError(

                "User role could not be determined for TPQC assessment"

            );

        }



        const assessment =

            await db.tpqcAssessments.create(

                {

                    Id: generateId(),

                    projectId: project.Id,
                    unitId: unit?.Id || null,
                    questionnaireId: questionnaire.Id,

                    userId,

                    role: applicationRole,

                    assessmentDate,

                    status: "DRAFT",

                    clientReferenceId:

                        clientReferenceId || null,

                    lastSyncedAt: new Date(),

                },

                { transaction }

            );



        await db.tpqcAuditLogs.create(

            {

                Id: generateId(),

                userId,

                action: "CREATE_ASSESSMENT",

                entityType: "tpqc_assessments",

                entityId: assessment.Id,

                newData: {

                    projectId: project.Id,

                    questionnaireId:

                        questionnaire.Id,

                },

            },

            { transaction }

        );



        await transaction.commit();



        return getAssessmentById(

            assessment.Id,

            userId

        );

    } catch (error) {

        await transaction.rollback();

        throw error;

    }

};



const getAssessmentById = async (

    assessmentId,

    userId

) => {

    const assessment =

        await db.tpqcAssessments.findByPk(

            assessmentId,

            {

                include: [

                    {
                        model: db.projects,

                        as: "project",

                    },

                    {
                        model: db.projectUnitDetails,

                        as: "unit",

                    },



                    {

                        model: db.tpqcQuestionnaires,

                        as: "questionnaire",

                        include: [

                            {

                                model: db.tpqcMainHeadings,

                                as: "headings",

                                include: [

                                    {

                                        model: db.tpqcQuestions,

                                        as: "questions",

                                        include: [

                                            {

                                                model:

                                                    db.tpqcQuestionOptions,

                                                as: "options",
                                            },
                                        ],
                                    },
                                ],
                            },
                        ],
                    },
                    {
                        model: db.tpqcAssessmentResponses,
                        as: "responses",
                        include: [
                            {
                                model: db.tpqcQuestions,
                                as: "question",
                            },
                        ],
                    },
                ],
            }
        );
    if (!assessment) {
        throw createError("Assessment not found", 404);
    }

    if (assessment.userId !== userId) {
        throw createError(
            "You are not authorized to view this assessment",
            403
        );
    }

    const context = await getCurrentUserContext(userId);

    assessment.questionnaire = filterQuestionnaireForRole(
        assessment.questionnaire,
        context
    );

    return assessment;
};

const submitProjectAnswers = async (
    payload,
    userId
) => {
    const {
        projectId,
        unitId,
        assessmentDate,
        answers,
        assessment,
        responses,
    } = payload || {};

    const submittedAnswers = answers || assessment || responses;

    const projectIdentifier = unitId || projectId;
    if (!projectIdentifier) {
        throw createError("unitId is required");
    }

    if (!Array.isArray(submittedAnswers)) {
        throw createError("answers must be an array");
    }

    const questionIds = submittedAnswers.map(
        (item) => item?.questionId
    );
    const duplicateQuestionId = questionIds.find(
        (questionId, index) =>
            questionId && questionIds.indexOf(questionId) !== index
    );

    if (duplicateQuestionId) {
        throw createError(
            `Duplicate answer provided for question: ${duplicateQuestionId}`
        );
    }

    const normalizedAnswers = submittedAnswers.map((item) => ({
        ...item,
    }));
    const questionDefinitions = await db.tpqcQuestions.findAll({
        where: {
            Id: questionIds.filter(Boolean),
        },
        attributes: ["Id", "questionType", "visibleWhen", "isActive", "status"],
    });
    const questionDefinitionById = new Map(
        questionDefinitions.map((question) => [
            String(question.Id),
            question,
        ])
    );
    const answersByQuestionId = new Map(
        normalizedAnswers.map((item) => [
            String(item.questionId),
            item,
        ])
    );

    for (const question of questionDefinitions) {
        if (
            question.isActive === false ||
            String(question.status || "").toUpperCase() === "INACTIVE"
        ) {
            continue;
        }

        const conditions = Array.isArray(question.visibleWhen)
            ? question.visibleWhen
            : [];

        for (const condition of conditions) {
            const parentQuestion = questionDefinitionById.get(
                String(condition?.key)
            );
            if (parentQuestion?.questionType === "DROPDOWN") {
                continue;
            }

            const parentAnswer = answersByQuestionId.get(
                String(condition?.key)
            );
            if (!parentAnswer) {
                continue;
            }

            const conditionValue = String(condition.value).toUpperCase();
            const followUpAnswer = normalizedAnswers.find(
                (item) => String(item.questionId) === String(question.Id)
            );
            if (!followUpAnswer) {
                continue;
            }

            if (
                conditionValue === "NO" &&
                question.questionType === "TEXT"
            ) {
                const reason =
                    followUpAnswer.response ?? followUpAnswer.answer;
                if (reason !== null && reason !== undefined) {
                    parentAnswer.noReason = String(reason).trim();
                }
            }

            if (
                conditionValue === "YES" &&
                question.questionType === "IMAGE"
            ) {
                const imageProof =
                    followUpAnswer.proof ??
                    followUpAnswer.proofs ??
                    (followUpAnswer.response ?? followUpAnswer.answer);
                if (imageProof && imageProof !== "__FILE__") {
                    parentAnswer.proof = imageProof;
                }
            }
        }
    }

    const draft = await createAssessment(
        {
            ...(unitId
                ? { unitId }
                : { projectId }),
            assessmentDate:
                assessmentDate ||
                new Date().toISOString().slice(0, 10),
        },
        userId
    );

    const assessmentId = draft.Id || draft.id;

    if (!assessmentId) {
        throw createError(
            "Assessment draft could not be created",
            500
        );
    }

    await saveResponses(
        assessmentId,
        {
            responses: normalizedAnswers.map((item) => ({
                questionId: item.questionId,
                response:
                    item.response ?? item.answer,
                noReason: item.noReason ?? null,
                selectedOptionId:
                    item.selectedOptionId ?? null,
                proof: item.proof ?? null,
            })),
        },
        userId
    );

    return submitAssessment(assessmentId, userId);
};


const validateResponse = (question, response) => {
    const type = question.questionType;

    if (
        question.isMandatory &&
        (response === null || response === undefined || response === "")
    ) {
        throw createError(
            `Mandatory question is unanswered: ${question.questionText}`
        );
    }

    if (response === null || response === undefined || response === "") {
        return;
    }

    if (type === "INTEGER") {
        if (
            Number.isInteger(response) === false &&
            Number.isInteger(Number(response)) === false
        ) {
            throw createError(
                `Integer value required for: ${question.questionText}`
            );
        }
    }

    // only test

    if (type === "YES_NO") {
        const normalized = String(response).toUpperCase();

        if (normalized !== "YES" && normalized !== "NO") {
            throw createError(
                `YES or NO required for: ${question.questionText}`
            );
        }
    }

    if (type === "DATE") {
        const dateRegex = /^\d{2}-\d{2}-\d{4}$/;

        if (
            typeof response !== "string" ||
            !dateRegex.test(response)
        ) {
            throw createError(
                `Date must be in dd-MM-yyyy format for: ${question.questionText}`
            );
        }
    }
};



const saveResponses = async (

    assessmentId,

    payload,

    userId

) => {

    const transaction =

        await db.sequelize.transaction();



    try {

        const assessment =

            await db.tpqcAssessments.findByPk(

                assessmentId,

                {

                    transaction,

                }

            );



        if (!assessment) {

            throw createError(

                "Assessment not found",

                404

            );

        }



        if (assessment.userId !== userId) {

            throw createError(

                "You are not authorized to update this assessment",

                403

            );

        }



        if (!["DRAFT", "SUBMITTED"].includes(assessment.status)) {

            throw createError(

                "Only draft or submitted assessments can be modified",

                400

            );

        }



        if (!Array.isArray(payload?.responses)) {

            throw createError(

                "responses must be an array"

            );

        }

        if (payload.assessmentDate !== undefined) {
            const assessmentDate = String(payload.assessmentDate);
            const parsedDate = new Date(`${assessmentDate}T00:00:00.000Z`);

            if (
                !/^\d{4}-\d{2}-\d{2}$/.test(assessmentDate) ||
                Number.isNaN(parsedDate.getTime()) ||
                parsedDate.toISOString().slice(0, 10) !== assessmentDate
            ) {
                throw createError("assessmentDate must be in YYYY-MM-DD format");
            }

            assessment.assessmentDate = assessmentDate;
        }



        const context =

            await getCurrentUserContext(

                userId,

                transaction

            );



        const applicationRole =

            String(assessment.role || context.applicationRole || "")

                .trim()

                .toUpperCase();



        if (!applicationRole) {

            throw createError(

                "Assessment role could not be determined"

            );

        }



        for (const item of payload.responses) {

            const question =

                await db.tpqcQuestions.findByPk(

                    item.questionId,

                    {

                        include: [

                            {

                                model:

                                    db.tpqcQuestionOptions,

                                as: "options",

                                where: {

                                    isActive: true,

                                },

                                required: false,

                            },

                        ],

                        transaction,

                    }

                );



            if (!question) {
                throw createError(
                    `Question not found: ${item.questionId}`,
                    404
                );
            }

            const questionHeading =
                await db.tpqcMainHeadings.findOne({
                    where: {
                        Id: question.headingId,
                        questionnaireId:
                            assessment.questionnaireId,
                    },
                    transaction,
                });

            if (!questionHeading) {
                throw createError(
                    `Question not found: ${item.questionId}`,
                    404
                );
            }

            if (
                question.isActive === false ||
                String(question.status || "").toUpperCase() === "INACTIVE"
            ) {
                continue;
            }



            /*
             
             * Security: user cannot answer a question
             
             * assigned to another role.
             
             */

            if (

                !isQuestionApplicableToUser(

                    question.applicableRole,

                    context

                )

            ) {

                throw createError(

                    `Question is not applicable to your role: ${question.questionText}`,

                    403

                );

            }



            const response =

                item.response;



            validateResponse(

                question,

                response

            );

            const normalizedResponse = String(response).toUpperCase();
            const isYesNoAnswerQuestion =
                question.questionType === "YES_NO";

            if (
                isYesNoAnswerQuestion &&
                normalizedResponse === "YES" &&
                !item.proof
            ) {
                throw createError(
                    `Image or video is required for YES: ${question.questionText}`
                );
            }

            if (
                isYesNoAnswerQuestion &&
                normalizedResponse === "NO" &&
                !item.noReason?.trim()
            ) {
                throw createError(
                    `Reason for No is required for: ${question.questionText}`
                );
            }



            /*
             
             * YES_NO = NO requires mandatory reason.
             
             */

            /*
             
             * Dropdown validation.
             
             */

            let selectedOptionId = null;



            if (

                question.questionType ===

                "DROPDOWN"

            ) {

                const option =

                    question.options?.find(

                        (opt) =>

                            String(opt.Id) ===

                            String(item.selectedOptionId) ||

                            String(opt.optionValue) ===

                            String(response)

                    );



                if (!option) {

                    throw createError(

                        `Invalid dropdown option for: ${question.questionText}`

                    );

                }



                selectedOptionId = option.Id;

            }



            const values = {

                projectId: assessment.projectId,

                responseText: null,

                responseInteger: null,

                responseBoolean: null,

                selectedOptionId,
                noReason:
                    question.questionType === "YES_NO" &&

                        String(response).toUpperCase() ===

                        "NO"

                        ? item.noReason
                            ? String(item.noReason).trim()
                            : null
                        : null,

                proof:
                    item.proof ??
                    item.proofs ??
                    null,

            };



            switch (question.questionType) {

                case "TEXT":
                case "DATE":

                    values.responseText =

                        response === null ||

                            response === undefined

                            ? null

                            : String(response);

                    break;



                case "INTEGER":

                    values.responseInteger =

                        response === null ||

                            response === undefined ||

                            response === ""

                            ? null

                            : Number(response);

                    break;



                case "YES_NO":

                    values.responseBoolean =

                        String(response).toUpperCase() ===

                        "YES";

                    break;



                case "DROPDOWN":

                    break;


                case "IMAGE":

                    values.responseText = null;
                    values.proof =
                        values.proof ??
                        (response && response !== "__FILE__"
                            ? String(response)
                            : null);

                    break;

            }



            const existing =

                await db.tpqcAssessmentResponses.findOne(

                    {

                        where: {

                            assessmentId,

                            questionId: question.Id,

                        },

                        transaction,

                    }

                );



            if (existing) {
                await existing.update(values, { transaction });
            } else {
                await db.tpqcAssessmentResponses.create(
                    {
                        Id: generateId(),
                        assessmentId,
                        questionId: question.Id,
                        ...values,
                    },
                    { transaction }
                );
            }

            const followUpCondition = Array.isArray(question.visibleWhen)
                ? question.visibleWhen[0]
                : null;

            if (
                followUpCondition?.key &&
                ["NO", "YES"].includes(
                    String(followUpCondition.value).toUpperCase()
                )
            ) {
                const parentResponse =
                    await db.tpqcAssessmentResponses.findOne({
                        where: {
                            assessmentId,
                            questionId: followUpCondition.key,
                        },
                        transaction,
                    });

                if (parentResponse) {
                    if (
                        String(followUpCondition.value).toUpperCase() === "NO" &&
                        question.questionType === "TEXT"
                    ) {
                        await parentResponse.update(
                            {
                                noReason: values.responseText
                                    ? String(values.responseText).trim()
                                    : null,
                            },
                            { transaction }
                        );
                    }

                    if (
                        String(followUpCondition.value).toUpperCase() === "YES" &&
                        question.questionType === "IMAGE"
                    ) {
                        await parentResponse.update(
                            { proof: values.proof },
                            { transaction }
                        );
                    }
                }
            }

        }

        assessment.lastSyncedAt = new Date();



        await assessment.save({

            transaction,

        });



        await transaction.commit();



        return getAssessmentById(

            assessmentId,

            userId

        );

    } catch (error) {

        await transaction.rollback();

        throw error;

    }

};



const submitAssessment = async (

    assessmentId,

    userId

) => {

    const transaction =

        await db.sequelize.transaction();



    try {

        const assessment =

            await db.tpqcAssessments.findByPk(

                assessmentId,

                {

                    include: [

                        {

                            model:

                                db.tpqcQuestionnaires,

                            as: "questionnaire",

                            include: [

                                {

                                    model:

                                        db.tpqcMainHeadings,

                                    as: "headings",

                                    include: [

                                        {

                                            model:

                                                db.tpqcQuestions,

                                            as: "questions",

                                            include: [
                                                {
                                                    model: db.tpqcQuestionOptions,
                                                    as: "options",
                                                    where: {
                                                        isActive: true,
                                                    },
                                                    required: false,
                                                },
                                            ],

                                        },

                                    ],

                                },

                            ],

                        },



                        {

                            model:

                                db.tpqcAssessmentResponses,

                            as: "responses",

                        },

                    ],

                    transaction,

                }

            );



        if (!assessment) {

            throw createError(

                "Assessment not found",

                404

            );

        }



        if (assessment.userId !== userId) {

            throw createError(

                "You are not authorized to submit this assessment",

                403

            );

        }



        if (assessment.status !== "DRAFT") {

            throw createError(

                "Assessment has already been submitted"

            );

        }



        const context =

            await getCurrentUserContext(

                userId,

                transaction

            );



        const applicationRole =

            String(assessment.role || context.applicationRole || "")

                .trim()

                .toUpperCase();



        if (!applicationRole) {

            throw createError(

                "Assessment role could not be determined"

            );

        }



        const questions = [];



        for (

            const heading of

            assessment.questionnaire?.headings ||

            []

        ) {

            for (

                const question of

                heading.questions || []

            ) {

                if (

                    isQuestionApplicableToUser(

                        question.applicableRole,

                        context

                    )

                ) {

                    questions.push(question);

                }

            }

        }



        const responseMap =

            new Map(

                (assessment.responses || []).map(

                    (response) => [

                        response.questionId,

                        response,

                    ]

                )

            );



        for (const question of questions) {

            if (
                question.isActive === false ||
                String(question.status || "").toUpperCase() === "INACTIVE"
            ) {
                continue;
            }

            if (!question.isMandatory) {

                continue;

            }



            const response =

                responseMap.get(question.Id);



            if (!response) {

                throw createError(

                    `Mandatory question is unanswered: ${question.questionText}`

                );

            }



            let answered = false;



            switch (question.questionType) {

                case "TEXT":

                case "DATE":

                    answered =

                        response.responseText !==

                        null &&

                        String(

                            response.responseText

                        ).trim() !== "";

                    break;



                case "INTEGER":

                    answered =

                        response.responseInteger !==

                        null;

                    break;



                case "YES_NO":

                    answered =

                        response.responseBoolean !==

                        null;

                    if (
                        answered &&
                        response.responseBoolean === false &&
                        !response.noReason?.trim()
                    ) {
                        throw createError(
                            `Reason for No is required for: ${question.questionText}`
                        );
                    }

                    if (
                        answered &&
                        response.responseBoolean === true &&
                        !response.proof
                    ) {
                        throw createError(
                            `Image or video is required for YES: ${question.questionText}`
                        );
                    }



                    break;



                case "DROPDOWN":

                    answered =

                        response.selectedOptionId !==

                        null;

                    break;

            }



            if (!answered) {

                throw createError(

                    `Mandatory question is unanswered: ${question.questionText}`

                );

            }

        }



        assessment.status = "SUBMITTED";

        assessment.submittedAt = new Date();

        assessment.lastSyncedAt = new Date();



        await assessment.save({

            transaction,

        });



        await db.tpqcAuditLogs.create(

            {

                Id: generateId(),

                userId,

                action: "SUBMIT_ASSESSMENT",

                entityType: "tpqc_assessments",

                entityId: assessmentId,

                newData: {

                    status: "SUBMITTED",

                },

            },

            { transaction }

        );



        await transaction.commit();



        return getAssessmentById(

            assessmentId,

            userId

        );

    } catch (error) {

        await transaction.rollback();

        throw error;

    }

};



const listMyAssessments = async (

    userId,

    query = {}

) => {

    const where = {

        userId,

    };



    if (query.status) {

        where.status = query.status;

    }



    return db.tpqcAssessments.findAll({

        where,



        include: [

            {
                model: db.projects,

                as: "project",

                attributes: [

                    "Id",

                    "projectUniqueId",

                    "projectName",

                    "sectorId",

                    "projectTypeId",

                    "projectSubTypeId",

                    "unit_cost",

                ],

            },

            {
                model: db.projectUnitDetails,
                as: "unit",
            },



            {

                model: db.tpqcQuestionnaires,

                as: "questionnaire",

                attributes: [

                    "Id",

                    "questionnaireName",

                    "version",

                    "status",

                ],

            },

        ],



        order: [["createdAt", "DESC"]],

    });

};
const getUnitAssessmentResponses = async (unitIdentifier) => {
    const { unit, project } = await resolveProjectTarget(unitIdentifier);

    if (!unit) {
        throw createError("Unit not found", 404);
    }

    const assessments = await db.tpqcAssessments.findAll({
        where: {
            unitId: unit.Id,
            status: "SUBMITTED",
        },
        attributes: [
            "Id",
            "questionnaireId",
            "userId",
            "role",
            "assessmentDate",
            "submittedAt",
            "createdAt",
        ],
        include: [
            {
                model: db.users,
                as: "user",
                attributes: ["Id", "name", "firstName", "lastName", "roleId"],
                include: [
                    {
                        model: db.roles,
                        as: "role",
                        attributes: ["Id", "name", "label"],
                    },
                ],
            },
            {
                model: db.tpqcQuestionnaires,
                as: "questionnaire",
                attributes: ["Id", "questionnaireName", "version"],
            },
            {
                model: db.tpqcAssessmentResponses,
                as: "responses",
                attributes: [
                    "Id",
                    "questionId",
                    "responseText",
                    "responseInteger",
                    "responseBoolean",
                    "selectedOptionId",
                    "noReason",
                    "proof",
                ],
                include: [
                    {
                        model: db.tpqcQuestions,
                        as: "question",
                        attributes: [
                            "Id",
                            "questionText",
                            "questionType",
                            "isMandatory",
                            "displayOrder",
                            "visibleWhen",
                        ],
                        include: [
                            {
                                model: db.tpqcMainHeadings,
                                as: "heading",
                                attributes: ["Id", "headingName", "displayOrder"],
                            },
                        ],
                    },
                    {
                        model: db.tpqcQuestionOptions,
                        as: "selectedOption",
                        attributes: ["Id", "optionValue"],
                    },
                ],
            },
        ],
        order: [
            ["submittedAt", "DESC"],
            ["createdAt", "DESC"],
        ],
    });

    return {
        unit: {
            unitId: unit.Id,
            unitCode: unit.unitCode || unit.unitId || null,
            unitName: unit.titleOrProjectName || null,
            projectId: project.Id,
            projectUniqueId: project.projectUniqueId,
            projectName: project.projectName,
        },
        submissions: assessments.map((assessment) => {
            const responses = assessment.responses || [];
            const imageProofParentQuestionIds = new Set(
                responses
                    .filter(
                        (response) =>
                            response.question?.questionType === "IMAGE" &&
                            response.proof
                    )
                    .flatMap((response) =>
                        (Array.isArray(response.question?.visibleWhen)
                            ? response.question.visibleWhen
                            : []
                        )
                            .filter(
                                (condition) =>
                                    String(condition?.value).toUpperCase() ===
                                    "YES"
                            )
                            .map((condition) => String(condition.key))
                    )
            );

            return {
                assessmentId: assessment.Id,
                assessmentDate: assessment.assessmentDate,
                submittedAt: assessment.submittedAt,
                submittedBy: {
                    userId: assessment.user?.Id || assessment.userId,
                    name:
                        assessment.user?.name ||
                        [
                            assessment.user?.firstName,
                            assessment.user?.lastName,
                        ]
                            .filter(Boolean)
                            .join(" ") ||
                        null,
                    roleId: assessment.user?.roleId || null,
                    roleName: assessment.user?.role?.name || null,
                    roleLabel: assessment.user?.role?.label || null,
                },
                questionnaire: assessment.questionnaire
                    ? {
                        questionnaireId: assessment.questionnaire.Id,
                        questionnaireName:
                            assessment.questionnaire.questionnaireName,
                        version: assessment.questionnaire.version,
                    }
                    : null,
                responses: responses
                .map((response) => {
                    const question = response.question;
                    let answer = response.responseText;

                    if (response.responseInteger !== null) {
                        answer = response.responseInteger;
                    } else if (response.responseBoolean !== null) {
                        answer = response.responseBoolean ? "YES" : "NO";
                    } else if (response.selectedOption) {
                        answer = response.selectedOption.optionValue;
                    }

                    return {
                        questionId: response.questionId,
                        questionText: question?.questionText || null,
                        questionType: question?.questionType || null,
                        isMandatory: question?.isMandatory ?? null,
                        displayOrder: question?.displayOrder ?? null,
                        heading: question?.heading
                            ? {
                                headingId: question.heading.Id,
                                headingName: question.heading.headingName,
                                displayOrder: question.heading.displayOrder,
                            }
                            : null,
                        answer,
                        selectedOptionId: response.selectedOptionId,
                        noReason: response.noReason,
                        ...(imageProofParentQuestionIds.has(
                            String(response.questionId)
                        )
                            ? {}
                            : { proof: response.proof }),
                    };
                })
                .sort(
                    (left, right) =>
                        (left.heading?.displayOrder ?? 0) -
                            (right.heading?.displayOrder ?? 0) ||
                        (left.displayOrder ?? 0) - (right.displayOrder ?? 0)
                ),
            };
        }),
    };
};




module.exports = {

    getMyProjects,

    getProjectQuestionnaire,

    getProjectQuestionMapping,

    getProjectQuestionsByProjectId,

    getProjectQuestions,

    saveDeveloperQuestionnaire,

    submitProjectAnswers,

    createAssessment,

    getAssessmentById,

    saveResponses,

    submitAssessment,

    listMyAssessments,

    getUnitAssessmentResponses,

};