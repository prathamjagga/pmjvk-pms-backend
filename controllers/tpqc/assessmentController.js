"use strict";

const path = require("path");
const fs = require("fs");
const db = require("../../models");
const assessmentService = require("../../services/tpqc/tpqcAssessmentService");

const {
    successResponse,
    errorResponse,
} = require("../../utils/tpqcResponse");

const getUserId = (req) => {
    return (
        req.user?.userId ||
        req.user?.id ||
        req.user?.Id
    );
};

const getRequestBaseUrl = (req) => {
    const forwardedHost = req.get("x-forwarded-host")
        ?.split(",")[0]
        .trim();
    const host = forwardedHost || req.get("host");
    const forwardedProtocol = req.get("x-forwarded-proto")
        ?.split(",")[0]
        .trim();
    const protocol = forwardedProtocol || req.protocol;

    return host ? `${protocol}://${host}` : undefined;
};

const withPublicUploadUrls = (value, req) => {
    const baseUrl = (
        getRequestBaseUrl(req) ||
        process.env.APP_BASE_URL ||
        `http://localhost:${process.env.PORT || 3000}`
    ).replace(/\/+$/, "");

    const visit = (item) => {
        if (typeof item === "string") {
            return item.startsWith("/uploads/tpqc/")
                ? `${baseUrl}${item}`
                : item;
        }

        if (Array.isArray(item)) {
            return item.map(visit);
        }

        if (item && typeof item === "object") {
            const plainItem =
                typeof item.toJSON === "function" ? item.toJSON() : item;
            return Object.fromEntries(
                Object.entries(plainItem).map(([key, nestedValue]) => [
                    key,
                    visit(nestedValue),
                ])
            );
        }

        return item;
    };

    return visit(value);
};
//testing

const isQuestionActive = (question) =>
    question &&
    question.isActive !== false &&
    String(question.status || "").toUpperCase() !== "INACTIVE";


const prepareAssessmentResponses = async (req) => {
    let responses = req.body.responses ?? req.body.answers;

    if (typeof responses === "string") {
        try {
            responses = JSON.parse(responses);
        } catch {
            throw Object.assign(
                new Error("answers or responses must be valid JSON"),
                { statusCode: 400 }
            );
        }
    }

    if (!Array.isArray(responses)) {
        throw Object.assign(
            new Error("responses must be an array"),
            { statusCode: 400 }
        );
    }

    const prepared = responses.map((item) => ({ ...item }));
    const questionIds = prepared
        .map((item) => item.questionId)
        .filter(Boolean);
    const questionDefinitions = await db.tpqcQuestions.findAll({
        where: { Id: questionIds },
        attributes: ["Id", "questionType", "visibleWhen", "isActive", "status"],
    });
    const definitionById = new Map(
        questionDefinitions.map((question) => [
            String(question.Id),
            question,
        ])
    );
    const dropdownYesNoFollowUpIds = new Set(
        questionDefinitions
            .filter(
                (question) =>
                    Array.isArray(question.visibleWhen) &&
                    question.visibleWhen.some((condition) => {
                        const parent = definitionById.get(
                            String(condition?.key)
                        );

                        return (
                            parent?.questionType === "DROPDOWN" &&
                            ["YES", "NO"].includes(
                                String(condition?.value || "")
                                    .trim()
                                    .toUpperCase()
                            )
                        );
                    })
            )
            .map((question) => String(question.Id))
    );
    for (let index = prepared.length - 1; index >= 0; index--) {
        if (
            dropdownYesNoFollowUpIds.has(
                String(prepared[index].questionId)
            )
        ) {
            prepared.splice(index, 1);
        }
    }

    const yesNoParentIdsWithImage = new Set(
        questionDefinitions
            .filter(
                (question) =>
                    isQuestionActive(question) &&
                    question.questionType === "IMAGE"
            )
            .flatMap((question) =>
                Array.isArray(question.visibleWhen)
                    ? question.visibleWhen
                        .filter(
                            (condition) =>
                                String(condition?.value).toUpperCase() === "YES"
                        )
                        .map((condition) => condition.key)
                    : []
            )
            .filter(Boolean)
            .map(String)
    );
    const files = Array.isArray(req.files) ? req.files : [];
    let fileIndex = 0;

    for (const item of prepared) {
        const definition = definitionById.get(String(item.questionId));
        if (definition && !isQuestionActive(definition)) {
            item.response = item.response ?? item.answer;
            continue;
        }

        const response = item.response ?? item.answer;
        const normalizedResponse = String(response ?? "").toUpperCase();
        const isImageQuestion = definition?.questionType === "IMAGE";
        const isParentYesRequiringProof =
            definition?.questionType === "YES_NO" &&
            normalizedResponse === "YES" &&
            !yesNoParentIdsWithImage.has(String(item.questionId));

        if (
            isImageQuestion &&
            typeof response === "string" &&
            response.startsWith("/uploads/tpqc/")
        ) {
            const uploadsRoot = path.resolve(__dirname, "../../uploads");
            const resolvedFilePath = path.resolve(
                uploadsRoot,
                response.slice("/uploads/".length)
            );

            if (
                !resolvedFilePath.startsWith(`${uploadsRoot}${path.sep}`) ||
                !fs.existsSync(resolvedFilePath)
            ) {
                throw Object.assign(
                    new Error(`Uploaded file not found: ${response}`),
                    { statusCode: 400 }
                );
            }

            item.response = response;
            item.proof = item.proof ?? { path: response };
            continue;
        }

        if (isImageQuestion || isParentYesRequiringProof) {
            if (!item.proof) {
                const file = files[fileIndex++];
                if (!file) {
                    throw Object.assign(
                        new Error(
                            `Uploaded file is required for question: ${item.questionId}`
                        ),
                        { statusCode: 400 }
                    );
                }

                const filePath = `/uploads/${path.relative(
                    path.join(__dirname, "../../uploads"),
                    file.path
                ).replace(/\\/g, "/")}`;
                item.proof = {
                    path: filePath,
                    originalName: file.originalname,
                    mimeType: file.mimetype,
                };
                if (isImageQuestion) {
                    item.response = filePath;
                    continue;
                }
            }
        }

        item.response = response;
    }

    const preparedByQuestionId = new Map(
        prepared.map((item) => [String(item.questionId), item])
    );
    for (const question of questionDefinitions) {
        if (!isQuestionActive(question)) {
            continue;
        }
        if (dropdownYesNoFollowUpIds.has(String(question.Id))) {
            continue;
        }

        const condition = Array.isArray(question.visibleWhen)
            ? question.visibleWhen[0]
            : null;
        const parentDefinition = condition
            ? definitionById.get(String(condition.key))
            : null;
        if (parentDefinition?.questionType === "DROPDOWN") {
            continue;
        }

        const parent = condition
            ? preparedByQuestionId.get(String(condition.key))
            : null;
        const followUp = preparedByQuestionId.get(String(question.Id));

        if (!parent || !followUp) {
            continue;
        }

        if (
            String(condition.value).toUpperCase() === "NO" &&
            question.questionType === "TEXT"
        ) {
            parent.noReason = String(
                followUp.response ?? followUp.answer ?? ""
            ).trim();
        }

        if (
            String(condition.value).toUpperCase() === "YES" &&
            question.questionType === "IMAGE"
        ) {
            parent.proof = followUp.proof ?? {
                path: followUp.response ?? followUp.answer,
            };
        }
    }

    return prepared;
};
const getMyProjects = async (req, res) => {
    try {
        const userId = getUserId(req);

        const result =
            await assessmentService.getMyProjects(
                userId
            );

        return successResponse(
            res,
            result,
            "Assigned projects fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getProjectQuestionnaire = async (
    req,
    res
) => {
    try {
        const userId = getUserId(req);

        const result =
            await assessmentService.getProjectQuestionnaire(
                req.params.unitId || req.params.projectId,
                userId
            );

        return successResponse(
            res,
            result,
            "TPQC questionnaire fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const createAssessment = async (req, res) => {
    try {
        const userId = getUserId(req);

        const result =
            await assessmentService.createAssessment(
                req.body,
                userId
            );

        return successResponse(
            res,
            result,
            "Assessment draft created successfully",
            201
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getAssessment = async (req, res) => {
    try {
        const userId = getUserId(req);

        const result =
            await assessmentService.getAssessmentById(
                req.params.id,
                userId
            );

        return successResponse(
            res,
            withPublicUploadUrls(result, req),
            "Assessment fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getAssessmentQuestions = async (req, res) => {
    try {
        const result = await assessmentService.getAssessmentQuestions(
            req.params.id,
            getUserId(req)
        );

        return successResponse(
            res,
            result,
            "Assessment questions fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const saveResponses = async (req, res) => {
    try {
        const userId = getUserId(req);
        const responses = await prepareAssessmentResponses(req);

        const result =
            await assessmentService.saveResponses(
                req.params.id,
                {
                    assessmentDate: req.body.assessmentDate,
                    responses,
                },
                userId
            );

        return successResponse(
            res,
            withPublicUploadUrls(result, req),
            "Assessment responses saved successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const submitAssessment = async (
    req,
    res
) => {
    try {
        const userId = getUserId(req);

        const result =
            await assessmentService.submitAssessment(
                req.params.id,
                userId
            );

        return successResponse(
            res,
            withPublicUploadUrls(result, req),
            "Assessment submitted successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getMyAssessments = async (
    req,
    res
) => {
    try {
        const userId = getUserId(req);

        const result =
            await assessmentService.listMyAssessments(
                userId,
                req.query
            );

        return successResponse(
            res,
            result,
            "Assessments fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getUnitAssessmentResponses = async (req, res) => {
    try {
        const result =
            await assessmentService.getUnitAssessmentResponses(
                req.params.unitId
            );

        return successResponse(
            res,
            withPublicUploadUrls(result, req),
            "Unit assessment responses fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getProjectQuestions = async (
    req,
    res
) => {

    try {

        const userId = getUserId(req);

        const result =
            await assessmentService.getProjectQuestions(
                {
                    sectorId: req.query.sectorId,
                    projectTypeId: req.query.projectTypeId,
                    archetypeId: req.query.archetypeId,
                },
                userId,
                getRequestBaseUrl(req)
            );

        return successResponse(
            res,
            result,
            "Questions fetched successfully"
        );

    } catch (error) {

        return errorResponse(
            res,
            error
        );
    }
};

const getProjectQuestionsByProjectId = async (
    req,
    res
) => {
    try {
        const userId = getUserId(req);

        const result =
            await assessmentService.getProjectQuestionsByProjectId(
                req.params.unitId || req.params.projectId,
                userId,
                getRequestBaseUrl(req)
            );

        return successResponse(
            res,
            result,
            "Questions fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const saveDeveloperQuestionnaire = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await assessmentService
                .saveDeveloperQuestionnaire(
                    req.body,
                    userId
                );

        return successResponse(
            res,
            result,
            "Questionnaire responses saved successfully"
        );

    } catch (error) {

        return errorResponse(
            res,
            error
        );
    }
};

const submitProjectAnswers = async (req, res) => {
    try {
        const userId = getUserId(req);
        let answers = req.body.answers ?? req.body["answers[]"];

        for (
            let parseDepth = 0;
            typeof answers === "string" && parseDepth < 3;
            parseDepth += 1
        ) {
            try {
                answers = JSON.parse(answers);
            } catch {
                return errorResponse(res, {
                    statusCode: 400,
                    message: "answers must be valid JSON",
                });
            }
        }

        if (
            answers &&
            !Array.isArray(answers) &&
            typeof answers === "object"
        ) {
            const indexedKeys = Object.keys(answers);
            if (indexedKeys.every((key) => /^\d+$/.test(key))) {
                answers = indexedKeys
                    .sort((left, right) => Number(left) - Number(right))
                    .map((key) => answers[key]);
            } else if (answers.questionId) {
                answers = [answers];
            }
        }

        if (Array.isArray(answers)) {
            try {
                answers = answers.map((item) => {
                    let parsedItem = item;
                    for (
                        let parseDepth = 0;
                        typeof parsedItem === "string" && parseDepth < 3;
                        parseDepth += 1
                    ) {
                        parsedItem = JSON.parse(parsedItem);
                    }
                    return parsedItem;
                });
            } catch {
                return errorResponse(res, {
                    statusCode: 400,
                    message: "Each answers form-data entry must be valid JSON",
                });
            }
        }

        if (!Array.isArray(answers)) {
            return errorResponse(res, {
                statusCode: 400,
                message:
                    "answers must be a JSON array in one form-data text field, or indexed answers[0], answers[1] fields",
            });
        }

        const questionIds = Array.isArray(answers)
            ? answers.map((item) => item?.questionId).filter(Boolean)
            : [];
        const questionDefinitions = await db.tpqcQuestions.findAll({
            where: { Id: questionIds },
            attributes: ["Id", "questionType", "visibleWhen", "isActive", "status"],
        });
        const questionDefinitionMap = new Map(
            questionDefinitions.map((question) => [
                String(question.Id),
                question,
            ])
        );
        const dropdownYesNoFollowUpIds = new Set(
            questionDefinitions
                .filter(
                    (question) =>
                        Array.isArray(question.visibleWhen) &&
                        question.visibleWhen.some((condition) => {
                            const parent = questionDefinitionMap.get(
                                String(condition?.key)
                            );

                            return (
                                parent?.questionType === "DROPDOWN" &&
                                ["YES", "NO"].includes(
                                    String(condition?.value || "")
                                        .trim()
                                        .toUpperCase()
                                )
                            );
                        })
                )
                .map((question) => String(question.Id))
        );
        answers = answers.filter(
            (item) =>
                !dropdownYesNoFollowUpIds.has(String(item?.questionId))
        );

        const imageFollowUpParentIds = new Set(
            questionDefinitions
                .filter(
                    (question) =>
                        isQuestionActive(question) &&
                        question.questionType === "IMAGE"
                )
                .flatMap((question) =>
                    Array.isArray(question.visibleWhen)
                        ? question.visibleWhen
                            .map((condition) => condition?.key)
                            .filter(Boolean)
                        : []
                )
                .map(String)
        );

        const files = Array.isArray(req.files) ? req.files : [];
        const requiresUpload = (item) => {
            const rawAnswer = String(item?.answer ?? "").trim();
            const answer = rawAnswer.toUpperCase();
            const questionDefinition = questionDefinitionMap.get(
                String(item?.questionId)
            );

            if (
                questionDefinition &&
                !isQuestionActive(questionDefinition)
            ) {
                return false;
            }

            const questionType = String(
                questionDefinition?.questionType || item?.questionType || ""
            ).toUpperCase();

            if (questionType === "DROPDOWN") {
                return false;
            }

            if (questionType === "IMAGE") {
                return !rawAnswer || answer === "FILE" || answer === "__FILE__";
            }

            return (
                (answer === "YES" &&
                    !imageFollowUpParentIds.has(String(item?.questionId))) ||
                answer === "FILE" ||
                answer === "__FILE__"
            );
        };
        const expectedFileCount = Array.isArray(answers)
            ? answers.filter(requiresUpload).length
            : 0;

        if (files.length !== expectedFileCount) {
            throw Object.assign(
                new Error(
                    `Uploaded file count mismatch: expected ${expectedFileCount}, received ${files.length}`
                ),
                { statusCode: 400 }
            );
        }

        let fileIndex = 0;

        if (Array.isArray(answers)) {
            answers = answers.map((item) => {
                const rawAnswer = String(item?.answer || "").trim();
                const answer = rawAnswer.toUpperCase();
                const questionDefinition = questionDefinitionMap.get(
                    String(item?.questionId)
                );
                if (
                    questionDefinition &&
                    !isQuestionActive(questionDefinition)
                ) {
                    return item;
                }

                const questionType = String(
                    questionDefinition?.questionType || item?.questionType || ""
                ).toUpperCase();

                if (questionType === "IMAGE" && rawAnswer) {
                    if (rawAnswer.startsWith("/uploads/tpqc/")) {
                        const uploadsRoot = path.resolve(
                            __dirname,
                            "../../uploads"
                        );
                        const resolvedFilePath = path.resolve(
                            uploadsRoot,
                            rawAnswer.slice("/uploads/".length)
                        );

                        if (
                            !resolvedFilePath.startsWith(
                                `${uploadsRoot}${path.sep}`
                            )
                        ) {
                            throw Object.assign(
                                new Error("Invalid TPQC upload path"),
                                { statusCode: 400 }
                            );
                        }

                        if (!fs.existsSync(resolvedFilePath)) {
                            throw Object.assign(
                                new Error(
                                    `Uploaded file not found: ${rawAnswer}`
                                ),
                                { statusCode: 400 }
                            );
                        }
                    }

                    if (answer !== "FILE" && answer !== "__FILE__") {
                        return {
                            ...item,
                            answer: rawAnswer,
                            proof: item.proof ?? { path: rawAnswer },
                        };
                    }
                }

                if (!requiresUpload(item)) {
                    return item;
                }

                const file = files[fileIndex++];
                if (!file) {
                    throw Object.assign(
                        new Error(
                            `Uploaded file is required for question: ${item.questionId}`
                        ),
                        { statusCode: 400 }
                    );
                }

                const filePath = `/uploads/${path.relative(
                    path.join(__dirname, "../../uploads"),
                    file.path
                ).replace(/\\/g, "/")}`;

                if (answer === "YES" || questionType === "IMAGE") {
                    return {
                        ...item,
                        answer:
                            questionType === "IMAGE"
                                ? filePath
                                : item.answer,
                        proof: {
                            path: filePath,
                            originalName: file.originalname,
                            mimeType: file.mimetype,
                        },
                    };
                }

                return {
                    ...item,
                    answer: filePath,
                };
            });
        }

        const result =
            await assessmentService.submitProjectAnswers(
                {
                    ...req.body,
                    ...(req.params.unitId
                        ? { unitId: req.params.unitId }
                        : {}),
                    answers,
                },
                userId
            );

        return successResponse(
            res,
            withPublicUploadUrls(result, req),
            "Assessment submitted successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

module.exports = {
    getMyProjects,
    getProjectQuestionnaire,
    createAssessment,
    getProjectQuestions,
    getProjectQuestionsByProjectId,
    saveDeveloperQuestionnaire,
    submitProjectAnswers,
    getAssessment,
    getAssessmentQuestions,
    saveResponses,
    submitAssessment,
    getMyAssessments,
    getUnitAssessmentResponses,
};