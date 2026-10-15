"use strict";

const questionnaireService = require("../../services/tpqc/tpqcQuestionnaireService");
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

const createQuestionnaire = async (req, res) => {
    try {
        const userId = getUserId(req);

        const result =
            await questionnaireService.createQuestionnaire(
                req.body,
                userId
            );

        return successResponse(
            res,
            result,
            "Questionnaire created successfully",
            201
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getQuestionnaires = async (req, res) => {
    try {
        const result =
            await questionnaireService.listQuestionnaires(
                req.query
            );

        return successResponse(
            res,
            result,
            "Questionnaires fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getApplicableRoles = async (req, res) => {
    try {
        const result = await questionnaireService.getTpqcRoles();
        return successResponse(
            res,
            result,
            "TPQC applicable roles fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const getQuestionnaire = async (req, res) => {
    try {
        const result =
            await questionnaireService.getQuestionnaireById(
                req.params.id
            );

        return successResponse(
            res,
            result,
            "Questionnaire fetched successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const publishQuestionnaire = async (
    req,
    res
) => {
    try {
        const userId = getUserId(req);

        const result =
            await questionnaireService.publishQuestionnaire(
                req.params.id,
                userId
            );

        return successResponse(
            res,
            result,
            "Questionnaire published successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const deactivateQuestionnaire = async (
    req,
    res
) => {
    try {
        const userId = getUserId(req);

        const result =
            await questionnaireService.deactivateQuestionnaire(
                req.params.id,
                userId
            );

        return successResponse(
            res,
            result,
            "Questionnaire deactivated successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

const activateQuestionnaire = async (req, res) => {
    try {
        const result = await questionnaireService.activateQuestionnaire(
            req.params.id,
            getUserId(req)
        );

        return successResponse(
            res,
            result,
            "Questionnaire activated successfully"
        );
    } catch (error) {
        return errorResponse(res, error);
    }
};

module.exports = {
    createQuestionnaire,
    getQuestionnaires,
    getApplicableRoles,
    getQuestionnaire,
    publishQuestionnaire,
    deactivateQuestionnaire,
    activateQuestionnaire,
};