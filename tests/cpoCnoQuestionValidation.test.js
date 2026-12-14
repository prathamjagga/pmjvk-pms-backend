"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    isQuestionVisible,
    normalizeQuestionPayload,
    shouldRequireGeoTaggedPhotos,
    validateAnswer,
} = require("../utils/cpoCnoQuestionValidation");

test("question creation requires a stable key and valid choice options", () => {
    const question = normalizeQuestionPayload(
        {
            questionKey: "asset_condition",
            section: "QUALITY",
            sectionLabel: "Quality",
            questionText: "Rate the asset condition",
            inputType: "SELECT",
            options: ["Good", "Poor"],
        },
        { create: true }
    );

    assert.equal(question.questionKey, "asset_condition");
    assert.deepEqual(question.options, ["Good", "Poor"]);
    assert.throws(
        () =>
            normalizeQuestionPayload(
                {
                    questionKey: "Asset Condition",
                    section: "QUALITY",
                    sectionLabel: "Quality",
                    questionText: "Rate the asset condition",
                    inputType: "SELECT",
                    options: [],
                },
                { create: true }
            ),
        /questionKey/
    );
    assert.throws(
        () =>
            normalizeQuestionPayload(
                {
                    questionKey: "asset_condition",
                    section: "QUALITY",
                    sectionLabel: "Quality",
                    questionText: "Rate the asset condition",
                    inputType: "SELECT",
                    options: [],
                },
                { create: true }
            ),
        /require at least one option/
    );
});

test("PHOTO and VIDEO are media question types, not JSON answer types", () => {
    for (const inputType of ["PHOTO", "VIDEO"]) {
        const question = normalizeQuestionPayload(
            {
                questionKey: `field_${inputType.toLowerCase()}`,
                section: "MEDIA",
                sectionLabel: "Media",
                questionText: `Upload ${inputType.toLowerCase()}`,
                inputType,
            },
            { create: true }
        );

        assert.deepEqual(question.options, []);
        assert.match(
            validateAnswer(question, "file.jpg"),
            /Unsupported question input type/
        );
    }
});

test("answer validation enforces mandatory fields and configured choices", () => {
    const requiredYesNo = {
        questionKey: "asset_present",
        questionText: "Is the asset present?",
        inputType: "YES_NO",
        isRequired: true,
        options: [],
    };
    const select = {
        questionKey: "quality",
        questionText: "Quality",
        inputType: "SELECT",
        isRequired: true,
        options: ["Satisfactory", "Unsatisfactory"],
    };

    assert.equal(
        validateAnswer(requiredYesNo, undefined, { enforceRequired: true }),
        "This answer is required"
    );
    assert.equal(
        validateAnswer(
            {
                questionKey: "asset_name",
                questionText: "Asset name",
                inputType: "TEXT",
                isRequired: true,
            },
            "   ",
            { enforceRequired: true }
        ),
        "This answer is required"
    );
    assert.equal(validateAnswer(requiredYesNo, "NO"), null);
    assert.match(validateAnswer(select, "Unknown"), /configured options/);
    assert.match(
        validateAnswer(
            {
                questionKey: "operational_days_per_week",
                inputType: "NUMBER",
            },
            " "
        ),
        /valid number/
    );
    assert.match(
        validateAnswer(
            {
                questionKey: "operational_days_per_week",
                inputType: "NUMBER",
            },
            8
        ),
        /cannot exceed 7/
    );
});

test("conditional questions are required only when their parent answer matches", () => {
    const followUp = {
        questionKey: "days_open",
        questionText: "Days open per week",
        inputType: "NUMBER",
        isRequired: true,
        visibleWhen: {
            questionKey: "functional",
            equals: "YES",
        },
        options: [],
    };

    assert.equal(
        isQuestionVisible(followUp, { functional: "NO" }),
        false
    );
    assert.equal(
        isQuestionVisible(followUp, { functional: "YES" }),
        true
    );
    assert.equal(
        validateAnswer(followUp, undefined, { enforceRequired: true }),
        "This answer is required"
    );
});

test("geo-tagged photos are required only when the officer answers YES", () => {
    assert.equal(
        shouldRequireGeoTaggedPhotos({ geotagged_photos_taken: "YES" }),
        true
    );
    assert.equal(
        shouldRequireGeoTaggedPhotos({ geotagged_photos_taken: "yes" }),
        true
    );
    assert.equal(
        shouldRequireGeoTaggedPhotos({ geotagged_photos_taken: "NO" }),
        false
    );
    assert.equal(shouldRequireGeoTaggedPhotos({}), false);
});
