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

test("app Step 2 requires a completion photo for YES and tentative date for NO", () => {
    const noAnswers = { construction_completed: "NO" };
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "work_in_progress"), noAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "stipulated_completion_date"), noAnswers), true);
    assert.equal(APP_QUESTIONS.find((q) => q.questionKey === "stipulated_completion_date").questionText, "Tentative date of completion");
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "construction_completed_photo"), { construction_completed:"YES" }), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "construction_completed_photo"), noAnswers), false);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "stipulated_completion_date"), { construction_completed:"YES" }), false);
    assert.equal(APP_QUESTIONS.filter((q) => q.questionKey === "work_in_progress").length, 1);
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

test("app questionnaire response does not duplicate questions under data", async () => {
    const service = require("../services/cpoCnoAppQuestionnaireService");
    const controller = require("../controllers/cpoCnoAppQuestionnaireController");
    const original = service.getAppAssignmentQuestionnaire;
    service.getAppAssignmentQuestionnaire = async () => ({
        questions:[{ questionKey:"asset_id" }],
        sectionName:"Asset Details",
        current:1,
        nextpage:2,
        isnextlast:false,
        hasNextPage:true,
        isLastPage:false,
        totalPages:6,
        inspection:{ Id:"inspection-id" },
        requiredPhotoTypes:[],
    });
    const res = {
        statusCode:null,
        body:null,
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
    };
    try {
        await controller.getAssignmentQuestionnaire(
            { query:{ id:"assignment-id", current:"1" }, user:{ userId:"user-id" } },
            res
        );
    } finally {
        service.getAppAssignmentQuestionnaire = original;
    }
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.questions, [{ questionKey:"asset_id" }]);
    assert.equal(Object.hasOwn(res.body, "data"), false);
    assert.equal(Object.hasOwn(res.body, "inspection"), false);
});