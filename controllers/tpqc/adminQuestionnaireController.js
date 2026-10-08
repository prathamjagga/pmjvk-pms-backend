"use strict";

const service = require(
    "../../services/tpqc/adminQuestionnaireService"
);

const getUserId = (req) => {

    return (
        req?.user?.userId ||
        req?.user?.Id ||
        req?.user?.id ||
        null
    );
};


/*
|--------------------------------------------------------------------------
| Questionnaire
|--------------------------------------------------------------------------
*/

const updateQuestionnaire = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.updateQuestionnaire({
                userId,
                questionnaireId:
                    req.params.id,
                payload:
                    req.body || {},
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Questionnaire updated successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "updateQuestionnaire:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to update questionnaire",
        });
    }
};


const deleteQuestionnaire = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.deleteQuestionnaire({
                userId,
                questionnaireId:
                    req.params.id,
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Questionnaire deactivated successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "deleteQuestionnaire:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to deactivate questionnaire",
        });
    }
};


const cloneQuestionnaire = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.cloneQuestionnaire({
                userId,
                questionnaireId:
                    req.params.id,
                req,
            });

        return res.status(201).json({
            success: true,
            message:
                "Questionnaire cloned successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "cloneQuestionnaire:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to clone questionnaire",
        });
    }
};


/*
|--------------------------------------------------------------------------
| Headings
|--------------------------------------------------------------------------
*/

const addHeading = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.addHeading({
                userId,
                questionnaireId:
                    req.params.questionnaireId,
                payload:
                    req.body || {},
                req,
            });

        return res.status(201).json({
            success: true,
            message:
                "Heading created successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "addHeading:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to create heading",
        });
    }
};


const updateHeading = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.updateHeading({
                userId,
                headingId:
                    req.params.id,
                payload:
                    req.body || {},
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Heading updated successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "updateHeading:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to update heading",
        });
    }
};


const deleteHeading = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.deleteHeading({
                userId,
                headingId:
                    req.params.id,
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Heading deleted successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "deleteHeading:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to delete heading",
        });
    }
};


const reorderHeadings = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.reorderHeadings({
                userId,
                questionnaireId:
                    req.params.questionnaireId,
                headingIds:
                    req.body?.headingIds,
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Headings reordered successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "reorderHeadings:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to reorder headings",
        });
    }
};


/*
|--------------------------------------------------------------------------
| Questions
|--------------------------------------------------------------------------
*/

const getQuestionnaireQuestions = async (
    req,
    res
) => {
    try {
        const result =
            await service.getQuestionnaireQuestions({
                userId: getUserId(req),
                questionnaireId:
                    req.params.questionnaireId,
            });

        return res.status(200).json({
            success: true,
            message:
                "Questionnaire questions fetched successfully",
            data: result,
        });
    } catch (error) {
        console.error(
            "getQuestionnaireQuestions:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to fetch questionnaire questions",
        });
    }
};

const addQuestion = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.addQuestion({
                userId,
                headingId:
                    req.params.headingId,
                payload:
                    req.body || {},
                req,
            });

        return res.status(201).json({
            success: true,
            message:
                "Question created successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "addQuestion:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to create question",
        });
    }
};


const updateQuestion = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.updateQuestion({
                userId,
                questionId:
                    req.params.id,
                payload:
                    req.body || {},
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Question updated successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "updateQuestion:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to update question",
        });
    }
};

const bulkUpdateQuestions = async (
    req,
    res
) => {
    try {
        const result =
            await service.bulkUpdateQuestions({
                userId: getUserId(req),
                questionnaireId:
                    req.params.questionnaireId,
                questionUpdates:
                    req.body?.questions,
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Questions updated successfully",
            data: result,
        });
    } catch (error) {
        console.error("bulkUpdateQuestions:", error);

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to update questions",
        });
    }
};


const deleteQuestion = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.deleteQuestion({
                userId,
                questionId:
                    req.params.id,
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Question deleted successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "deleteQuestion:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to delete question",
        });
    }
};

const setQuestionActivation = async (
    req,
    res,
    isActive
) => {
    const action =
        isActive ? "activateQuestion" : "deactivateQuestion";

    try {
        const result =
            await service.updateQuestion({
                userId: getUserId(req),
                questionId: req.params.id,
                payload: { isActive },
                req,
            });

        return res.status(200).json({
            success: true,
            message: isActive
                ? "Question activated successfully"
                : "Question deactivated successfully",
            data: result,
        });
    } catch (error) {
        console.error(`${action}:`, error);

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                (isActive
                    ? "Unable to activate question"
                    : "Unable to deactivate question"),
        });
    }
};

const activateQuestion = (req, res) =>
    setQuestionActivation(req, res, true);

const deactivateQuestion = (req, res) =>
    setQuestionActivation(req, res, false);


const reorderQuestions = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.reorderQuestions({
                userId,
                headingId:
                    req.params.headingId,
                questionIds:
                    req.body?.questionIds,
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Questions reordered successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "reorderQuestions:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to reorder questions",
        });
    }
};


/*
|--------------------------------------------------------------------------
| Options
|--------------------------------------------------------------------------
*/

const addOption = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.addOption({
                userId,
                questionId:
                    req.params.questionId,
                payload:
                    req.body || {},
                req,
            });

        return res.status(201).json({
            success: true,
            message:
                "Option created successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "addOption:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to create option",
        });
    }
};


const updateOption = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.updateOption({
                userId,
                optionId:
                    req.params.id,
                payload:
                    req.body || {},
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Option updated successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "updateOption:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to update option",
        });
    }
};


const deleteOption = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.deleteOption({
                userId,
                optionId:
                    req.params.id,
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Option deleted successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "deleteOption:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to delete option",
        });
    }
};


const reorderOptions = async (
    req,
    res
) => {

    try {

        const userId =
            getUserId(req);

        const result =
            await service.reorderOptions({
                userId,
                questionId:
                    req.params.questionId,
                optionIds:
                    req.body?.optionIds,
                req,
            });

        return res.status(200).json({
            success: true,
            message:
                "Options reordered successfully",
            data: result,
        });

    } catch (error) {

        console.error(
            "reorderOptions:",
            error
        );

        return res.status(400).json({
            success: false,
            message:
                error.message ||
                "Unable to reorder options",
        });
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

    addQuestion,
    updateQuestion,
    bulkUpdateQuestions,
    deleteQuestion,
    activateQuestion,
    deactivateQuestion,
    reorderQuestions,
    getQuestionnaireQuestions,

    addOption,
    updateOption,
    deleteOption,
    reorderOptions,
};