"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getAppQuestionSet, APP_QUESTIONS } = require("../utils/cpoCnoAppQuestionnaireDefinition");
const { isVisible, validateAppAnswer } = require("../utils/cpoCnoAppQuestionnaireValidation");

test("app questionnaire has exactly six separate pages", () => {
    assert.equal(getAppQuestionSet({ current: 1 }).totalPages, 6);
    assert.equal(getAppQuestionSet({ current: 6 }).isLastPage, true);
    assert.equal(getAppQuestionSet({ current: 6 }).nextpage, null);
});

test("app Step 2 shows work progress and one stipulated DPR date only when construction is not completed", () => {
    const noAnswers = { construction_completed: "NO" };
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "work_in_progress"), noAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "stipulated_completion_date"), noAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "stipulated_completion_date"), { construction_completed:"YES" }), false);
});

test("app rating and utility photo requirements are conditional", () => {
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "quality_civil_work_photo"), { quality_civil_work:"Satisfactory" }), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "quality_basic_utilities_photo"), { quality_basic_utilities_accessibility:"Marginal" }), false);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "utility_functional_photo"), { utility_functional:"YES" }), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "utility_functional_photo"), { utility_functional:"NO" }), false);
});

test("app geo-tagged photos require three main views only when YES", () => {
    const yesAnswers = { geotagged_photos_taken:"YES" };
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "photo_front_board"), yesAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "photo_interior"), yesAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "photo_utility_block"), yesAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "app_photo_additional"), yesAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "app_photo_additional"), { geotagged_photos_taken:"NO" }), false);
});

test("app answer validation accepts YES/NO, valid choices and dates", () => {
    const yesNo = APP_QUESTIONS.find((q) => q.questionKey === "construction_completed");
    assert.equal(validateAppAnswer(yesNo, "YES"), null);
    assert.equal(validateAppAnswer(yesNo, "MAYBE"), "Answer must be YES or NO");
    const date = APP_QUESTIONS.find((q) => q.questionKey === "stipulated_completion_date");
    assert.equal(validateAppAnswer(date, "2026-12-31"), null);
});

test("app questionnaire uses the shared CPO/CNO inspection and media models", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const source = fs.readFileSync(
        path.join(__dirname, "../services/cpoCnoAppQuestionnaireService.js"),
        "utf8"
    );
    assert.match(source, /db\.cpoCnoInspections/);
    assert.match(source, /db\.cpoCnoInspectionPhotos/);
    assert.doesNotMatch(source, /cpoCnoAppInspections|cpoCnoAppInspectionMedia/);
});