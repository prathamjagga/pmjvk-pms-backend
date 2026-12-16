"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    getFixedQuestionSet,
    getFixedQuestions,
} = require("../utils/cpoCnoQuestionnaireDefinition");
const { isQuestionVisible } = require("../utils/cpoCnoQuestionValidation");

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

    assert.equal(firstPage.totalPages, 7);
    assert.equal(firstPage.hasNextPage, true);
    assert.equal(firstPage.isLastPage, false);
    assert.equal(finalPage.nextpage, null);
    assert.equal(finalPage.hasNextPage, false);
    assert.equal(finalPage.isLastPage, true);
    assert.equal(finalPage.isnextlast, false);
});

test("the web questionnaire follows the seven-step order and uses the updated fields", () => {
    const pages = Array.from({ length: 7 }, (_, index) =>
        getFixedQuestionSet({ current: index + 1 })
    );
    const questions = getFixedQuestions();
    const physicalProgressQuestions = new Map(
        pages[0].questions.map((question) => [question.questionKey, question])
    );
    const qualityQuestions = new Map(
        pages[1].questions.map((question) => [question.questionKey, question])
    );
    assert.deepEqual(
        pages.map((page) => page.sectionName),
        [
            "Physical Progress",
            "Quality & Safety",
            "Financial Progress",
            "Utilisation & Handover",
            "Beneficiary Coverage",
            "Remarks",
            "Geo-tagged Photos",
        ]
    );
    assert.deepEqual(
        pages[0].questions.map((question) => question.questionKey),
        [
            "asset_present",
            "construction_completed",
            "work_in_progress",
            "tentative_completion_date",
            "current_milestone",
            "bottleneck_identification",
        ]
    );
    assert.deepEqual(
        pages[1].questions.map((question) => question.questionKey),
        [
            "quality_civil_work",
            "quality_finishes_fixtures",
            "quality_basic_utilities_accessibility",
            "quality_basic_utilities_photo",
            "display_board_quality",
            "display_board_photo",
        ]
    );
    for (const questionKey of [
        "quality_civil_work",
        "quality_finishes_fixtures",
        "quality_basic_utilities_accessibility",
        "display_board_quality",
    ]) {
        assert.equal(qualityQuestions.get(questionKey).inputType, "RADIO");
        assert.deepEqual(qualityQuestions.get(questionKey).options, [
            "Satisfactory",
            "Marginal",
            "Unsatisfactory",
        ]);
    }
    assert.equal(pages[1].questions[3].questionText, "Basic utilities photograph");
    assert.equal(
        pages[1].questions[5].questionText,
        "PMJVK display board photograph"
    );
    assert.deepEqual(
        pages[2].questions.map((question) => question.questionKey),
        [
            "sanctioned_cost",
            "total_funds_released_to_agency",
            "expenditure_in_line_with_work",
            "idle_machinery_material_or_unspent_balance",
        ]
    );
    assert.equal(pages[2].questions[0].disabled, true);
    assert.equal(pages[2].questions[1].disabled, true);
    assert.equal(
        pages[2].questions[0].questionText,
        "5. Sanctioned Cost (₹ lakh)"
    );
    assert.equal(
        pages[2].questions[1].questionText,
        "Total funds released (₹ lakh)"
    );
    assert.deepEqual(
        pages[3].questions.map((question) => question.questionKey),
        [
            "formally_handed_over",
            "utility_functional",
            "used_for_sanctioned_purpose",
            "workmanship_rating",
        ]
    );
    assert.deepEqual(
        pages[3].questions[3].options,
        ["Excellent", "Good", "Average"]
    );
    assert.equal(pages[3].questions[3].inputType, "RADIO");
    assert.deepEqual(
        pages[4].questions.map((question) => question.questionKey),
        [
            "beneficiary_catchment_matches",
            "register_based_footfall_count",
            "register_based_footfall_female",
            "register_based_footfall_minority",
            "community_feedback_video_captured",
            "community_feedback_video_count",
            "community_feedback_video",
        ]
    );
    assert.equal(pages[4].questions[1].isRequired, false);
    assert.equal(pages[4].questions[1].visibleWhen, null);
    assert.equal(pages[4].questions[6].inputType, "VIDEO");
    assert.equal(pages[4].questions[6].multiple, true);
    assert.equal(pages[4].questions[6].maxFiles, 5);
    assert.equal(pages[4].questions[6].isRequired, false);
    assert.deepEqual(
        pages[5].questions.map((question) => question.questionKey),
        ["brief_remarks", "issue_requiring_attention"]
    );
    assert.equal(pages[5].questions[1].isRequired, false);
    assert.equal(pages[5].questions[1].visibleWhen, null);
    assert.deepEqual(
        pages[6].questions.map((question) => question.questionKey),
        [
            "photo_front_board",
            "photo_interior",
            "photo_utility_block",
            "photo_interaction",
            "joint_site_visit_confirmation",
            "visit_date",
            "signed_stamped_report",
        ]
    );
    assert.equal(pages[6].sectionHeading, "Geo-tagged Photographs");
    assert.match(
        pages[6].sectionDescription,
        /displayed after synchronization/
    );
    assert.match(pages[6].sectionNotice, /view-only/);
    assert.ok(
        pages[6].questions.slice(0, 4).every((question) => question.disabled)
    );
    assert.ok(
        pages[6].questions.slice(0, 4).every((question) => !question.isRequired)
    );
    assert.equal(pages[6].questions[4].inputType, "CHECKBOX");
    assert.equal(pages[6].questions[4].isRequired, true);
    assert.equal(pages[6].questions[5].inputType, "DATE");
    assert.equal(pages[6].questions[5].isRequired, true);
    assert.equal(pages[6].questions[6].inputType, "PDF");
    assert.equal(pages[6].questions[6].maxFiles, 1);
    assert.equal(pages[6].questions[6].isRequired, true);
    assert.equal(
        questions.some((question) => question.questionKey === "geotagged_photos_taken"),
        false
    );
    assert.equal(
        questions.some((question) => question.section === "ASSET_DETAILS"),
        false
    );
    for (const removedQuestionKey of [
        "asset_id",
        "asset_name_type",
        "state_ut_district_block_town",
        "inspecting_officer_type",
        "inspecting_officer_name",
        "inspecting_officer_designation",
        "accompanying_officer_name",
        "implementing_agency_officer_present",
        "implementing_officer_name",
        "implementing_officer_designation",
        "cpo_name_designation",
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
        "quality_defect_present",
        "quality_defect_location",
        "quality_defect_severity",
        "quality_defect_details",
        "quality_responsible_agency",
        "quality_corrective_action",
        "safety_measures_adequate",
        "safety_findings",
        "quality_certificates_available",
        "quality_certificate_gap",
        "reported_expenditure",
        "unspent_balance",
        "financial_data_as_of",
        "financial_figures_verified",
        "financial_discrepancy_present",
        "financial_discrepancy_details",
        "operational_days_per_week",
        "equipment_furniture_operational",
        "asset_adequately_staffed",
        "permanent_bilingual_board",
        "handover_date",
        "handover_document_available",
        "handover_pending_reason",
        "maintenance_funding_available",
        "maintenance_responsible_agency",
        "operational_constraints",
    ]) {
        assert.equal(
            questions.some((question) => question.questionKey === removedQuestionKey),
            false,
            `${removedQuestionKey} should not be in the web questionnaire`
        );
    }
    const constructionCompleted = physicalProgressQuestions.get(
        "construction_completed"
    );
    assert.equal(constructionCompleted.inputType, "YES_NO");
    assert.equal(constructionCompleted.isRequired, true);
    for (const questionKey of [
        "work_in_progress",
        "tentative_completion_date",
        "current_milestone",
        "bottleneck_identification",
    ]) {
        assert.equal(
            isQuestionVisible(
                physicalProgressQuestions.get(questionKey),
                { construction_completed: "NO" }
            ),
            true
        );
        assert.equal(
            isQuestionVisible(
                physicalProgressQuestions.get(questionKey),
                { construction_completed: "YES" }
            ),
            false
        );
        assert.equal(
            physicalProgressQuestions.get(questionKey).isRequired,
            true
        );
    }
    assert.equal(
        physicalProgressQuestions.get("tentative_completion_date").inputType,
        "DATE"
    );
    assert.equal(
        physicalProgressQuestions.get("current_milestone").inputType,
        "RADIO"
    );
    assert.deepEqual(
        physicalProgressQuestions.get("current_milestone").options,
        [
            "Foundation",
            "Plinth Level",
            "Superstructure",
            "Roofing",
            "Finishing & MEP",
        ]
    );
    assert.equal(
        physicalProgressQuestions.get("bottleneck_identification").inputType,
        "RADIO"
    );
    assert.deepEqual(
        physicalProgressQuestions.get("bottleneck_identification").options,
        [
            "Land dispute",
            "Forest clearance",
            "Delay in State Share release",
            "Agency cash flow",
            "Contractor dispute",
            "Scope revision",
            "No Delay",
        ]
    );
    assert.equal(
        questions.some(
            (question) =>
                question.questionKey === "financial_discrepancy_details"
        ),
        false
    );
    assert.equal(
        questions.some((question) => question.questionKey === "photo_asset_exterior"),
        false
    );
    assert.equal(
        questions.some(
            (question) => question.questionKey === "photo_quality_defect"
        ),
        false
    );
});
