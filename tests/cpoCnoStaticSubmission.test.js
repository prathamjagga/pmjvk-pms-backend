"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    validateStaticInspectionSubmission,
} = require("../utils/cpoCnoStaticSubmission");

test("static CPO/CNO submission accepts UI-defined answer keys without a question registry", () => {
    const submission = validateStaticInspectionSubmission({
        assignmentId: " assignment-1 ",
        answers: {
            asset_condition: "GOOD",
            construction_complete: true,
            services: ["OPD", "MATERNITY"],
        },
    });

    assert.deepEqual(submission, {
        assignmentId: "assignment-1",
        answers: {
            asset_condition: "GOOD",
            construction_complete: true,
            services: ["OPD", "MATERNITY"],
        },
    });
});

test("static CPO/CNO submission rejects a missing assignment or empty answers", () => {
    assert.throws(
        () =>
            validateStaticInspectionSubmission({
                answers: { answer_1: "YES" },
            }),
        { statusCode: 400, message: "assignmentId is required" }
    );
    assert.throws(
        () =>
            validateStaticInspectionSubmission({
                assignmentId: "assignment-1",
                answers: {},
            }),
        { statusCode: 400 }
    );
    assert.throws(
        () =>
            validateStaticInspectionSubmission({
                assignmentId: "assignment-1",
                answers: [{ questionId: "answer_1", answer: "YES" }],
            }),
        { statusCode: 400 }
    );
});

test("final static submission may use answers saved in earlier steps", () => {
    assert.deepEqual(
        validateStaticInspectionSubmission(
            { assignmentId: "assignment-1" },
            { allowMissingAnswers: true }
        ),
        {
            assignmentId: "assignment-1",
            answers: undefined,
        }
    );
});
