"use strict";

const path = require("path");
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
                req.params.projectId,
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
            result,
            "Assessment fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const saveResponses = async (req, res) => {
    try {
        const userId = getUserId(req);

        const result =
            await assessmentService.saveResponses(
                req.params.id,
                req.body,
                userId
            );

        return successResponse(
            res,
            result,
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
            result,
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
                userId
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
                req.params.projectId,
                userId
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
        let answers = req.body.answers;

        if (typeof answers === "string") {
            try {
                answers = JSON.parse(answers);
            } catch {
                return errorResponse(res, {
                    statusCode: 400,
                    message: "answers must be valid JSON",
                });
            }
        }

        const files = Array.isArray(req.files) ? req.files : [];
        let fileIndex = 0;

        if (Array.isArray(answers)) {
            answers = answers.map((item) => {
                if (
                    item?.answer !== "FILE" &&
                    item?.answer !== "__FILE__"
                ) {
                    return item;
                }

                const file = files[fileIndex++];
                if (!file) {
                    return item;
                }

                return {
                    ...item,
                    answer: `/uploads/${path.relative(
                        path.join(__dirname, "../../uploads"),
                        file.path
                    ).replace(/\\/g, "/")}`,
                };
            });
        }

        const result =
            await assessmentService.submitProjectAnswers(
                {
                    ...req.body,
                    answers,
                },
                userId
            );

        return successResponse(
            res,
            result,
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
    saveResponses,
    submitAssessment,
    getMyAssessments,
};