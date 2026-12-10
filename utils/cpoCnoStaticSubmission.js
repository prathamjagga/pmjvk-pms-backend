"use strict";

const validateStaticInspectionSubmission = (
    { assignmentId, answers } = {},
    { allowMissingAnswers = false } = {}
) => {
    if (typeof assignmentId !== "string" || !assignmentId.trim()) {
        throw Object.assign(new Error("assignmentId is required"), {
            statusCode: 400,
        });
    }

    if (answers === undefined && allowMissingAnswers) {
        return { assignmentId: assignmentId.trim(), answers: undefined };
    }

    if (
        typeof answers !== "object" ||
        answers === null ||
        Array.isArray(answers) ||
        Object.keys(answers).length === 0
    ) {
        throw Object.assign(
            new Error("answers must be a non-empty object keyed by question ID"),
            { statusCode: 400 }
        );
    }

    for (const questionId of Object.keys(answers)) {
        if (!questionId.trim() || questionId.length > 200) {
            throw Object.assign(
                new Error("Each answer key must contain 1 to 200 characters"),
                { statusCode: 400 }
            );
        }
    }

    return {
        assignmentId: assignmentId.trim(),
        answers,
    };
};

module.exports = { validateStaticInspectionSubmission };
