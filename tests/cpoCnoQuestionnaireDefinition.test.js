"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    getFixedQuestionSet,
    getFixedQuestions,
} = require("../utils/cpoCnoQuestionnaireDefinition");

test("officer questionnaire uses the fixed seeded questions, including media fields", () => {
    const questionKeys = getFixedQuestions().map((question) => question.questionKey);

    assert.ok(questionKeys.includes("construction_completed"));
    assert.ok(questionKeys.includes("photo_front_board"));
    assert.ok(questionKeys.includes("community_feedback_video"));
    assert.equal(questionKeys.includes("admin_only_custom_question"), false);
});

test("fixed questionnaire indicates when its current page is final", () => {
    const firstPage = getFixedQuestionSet({ current: 1 });
    const finalPage = getFixedQuestionSet({ current: firstPage.totalPages });

    assert.equal(firstPage.hasNextPage, true);
    assert.equal(firstPage.isLastPage, false);
    assert.equal(finalPage.nextpage, null);
    assert.equal(finalPage.hasNextPage, false);
    assert.equal(finalPage.isLastPage, true);
    assert.equal(finalPage.isnextlast, false);
});
