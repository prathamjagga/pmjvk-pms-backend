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

    assert.equal(firstPage.totalPages, 8);
    assert.equal(firstPage.hasNextPage, true);
    assert.equal(firstPage.isLastPage, false);
    assert.equal(finalPage.nextpage, null);
    assert.equal(finalPage.hasNextPage, false);
    assert.equal(finalPage.isLastPage, true);
    assert.equal(finalPage.isnextlast, false);
});

test("the web questionnaire follows the requested eight-step order and removes retired fields", () => {
    const pages = Array.from({ length: 8 }, (_, index) =>
        getFixedQuestionSet({ current: index + 1 })
    );
    const questions = getFixedQuestions();
    const firstPageQuestions = new Map(
        pages[0].questions.map((question) => [question.questionKey, question])
    );
    const projectStatus = questions.find(
        (question) => question.questionKey === "construction_completed"
    );

    assert.deepEqual(
        pages.map((page) => page.sectionName),
        [
            "Asset Details",
            "Physical Progress",
            "Quality & Safety",
            "Financial Progress",
            "Utilisation & Handover",
            "Beneficiary Coverage",
            "Remarks",
            "Geo-tagged Photos",
        ]
    );
    const inspectingOfficerType = firstPageQuestions.get(
        "inspecting_officer_type"
    );
    assert.equal(inspectingOfficerType.inputType, "RADIO");
    assert.equal(inspectingOfficerType.disabled, true);
    assert.deepEqual(inspectingOfficerType.options, [
        "CPO - Central Prabhari Officer",
        "CNO - Central Nodal Officer",
    ]);
    for (const removedQuestionKey of [
        "implementing_agency_officer_present",
        "implementing_officer_name",
        "implementing_officer_designation",
        "asset_category",
        "sanction_year",
        "approved_cost",
        "inspection_mode",
        "desk_inspection_reason",
        "asset_details_match",
        "asset_discrepancy_details",
        "inspecting_officer_department",
        "inspecting_officer_contact",
        "accompanying_officer_present",
        "accompanying_officer_designation",
        "accompanying_officer_department",
        "accompanying_officer_contact",
        "inspection_latitude",
        "inspection_longitude",
        "inspection_accuracy_m",
        "inspection_captured_at",
    ]) {
        assert.equal(
            questions.some((question) => question.questionKey === removedQuestionKey),
            false,
            `${removedQuestionKey} should not be in the web questionnaire`
        );
    }
    assert.deepEqual(projectStatus.options, [
        "Not started",
        "Ongoing",
        "Physically completed",
        "Operational",
        "Abandoned",
    ]);
    assert.ok(questions.some((question) => question.questionKey === "financial_discrepancy_details" && question.visibleWhen?.questionKey === "financial_discrepancy_present"));
    assert.ok(questions.some((question) => question.questionKey === "photo_asset_exterior"));
    assert.ok(questions.some((question) => question.questionKey === "photo_quality_defect" && question.visibleWhen?.questionKey === "quality_defect_present"));
});
