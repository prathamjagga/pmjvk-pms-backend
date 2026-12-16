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
    const radioQuestion = normalizeQuestionPayload(
        {
            questionKey: "officer_type",
            section: "DETAILS",
            sectionLabel: "Details",
            questionText: "Officer type",
            inputType: "RADIO",
            options: ["CPO", "CNO"],
        },
        { create: true }
    );
    assert.equal(radioQuestion.inputType, "RADIO");
    assert.equal(validateAnswer(radioQuestion, "CPO"), null);
    assert.match(validateAnswer(radioQuestion, "Unknown"), /configured options/);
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
    assert.throws(
        () =>
            normalizeQuestionPayload(
                {
                    questionKey: "officer_type",
                    section: "DETAILS",
                    sectionLabel: "Details",
                    questionText: "Officer type",
                    inputType: "RADIO",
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
    const requiredCheckbox = {
        questionKey: "joint_site_visit_confirmation",
        questionText: "Confirm the joint site visit declaration",
        inputType: "CHECKBOX",
        isRequired: true,
    };
    assert.equal(validateAnswer(requiredCheckbox, true), null);
    assert.equal(
        validateAnswer(requiredCheckbox, false),
        null
    );
    assert.equal(
        validateAnswer(requiredCheckbox, false, { enforceRequired: true }),
        "This confirmation must be checked"
    );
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

test("visit GPS and progress values are range-checked without rejecting southern or western coordinates", () => {
    const latitude = {
        questionKey: "inspection_latitude",
        inputType: "NUMBER",
    };
    const longitude = {
        questionKey: "inspection_longitude",
        inputType: "NUMBER",
    };
    const percentage = {
        questionKey: "physical_progress_percentage",
        inputType: "NUMBER",
    };

    assert.equal(validateAnswer(latitude, -12.9), null);
    assert.equal(validateAnswer(longitude, -77.2), null);
    assert.match(validateAnswer(latitude, 91), /coordinate range/);
    assert.match(validateAnswer(longitude, -181), /coordinate range/);
    assert.match(validateAnswer(percentage, 101), /cannot exceed 100/);
});

test("device capture timestamps and officer contact numbers are validated", () => {
    const capturedAt = {
        questionKey: "inspection_captured_at",
        inputType: "TEXT",
    };
    const contact = {
        questionKey: "accompanying_officer_contact",
        inputType: "TEXT",
    };

    assert.equal(validateAnswer(capturedAt, "2026-12-01T10:30:00+05:30"), null);
    assert.match(validateAnswer(capturedAt, "not-a-timestamp"), /date and time/);
    assert.equal(validateAnswer(contact, "+91 98765 43210"), null);
    assert.match(validateAnswer(contact, "1234"), /Indian mobile number/);
});
