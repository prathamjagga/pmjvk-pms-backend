"use strict";

const {
    QUESTIONS,
} = require("../migrations/20261113120000-create-cpo-cno-field-visit-module");
const {
    MEDIA_QUESTIONS,
} = require("../migrations/20261117160000-add-question-attached-media-to-cpo-cno");
const { paginateQuestionSections } = require("./cpoCnoQuestionnairePagination");

const RETIRED_WEB_QUESTION_KEYS = new Set([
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
    "asset_identifiable",
    "actual_start_date",
    "actual_completion_date",
    "physical_progress_percentage",
    "scope_matches_sanction",
    "scope_variance_details",
    "project_delayed",
    "delay_reasons",
    "stipulated_completion_date",
    "sanctioned_start_date",
    "actual_revised_completion_date",
    "milestone_progress",
    "bottleneck_causes",
    "quality_defect_present",
    "quality_defect_location",
    "quality_defect_severity",
    "quality_defect_details",
    "photo_quality_defect",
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
    "geotagged_photos_taken",
    "photo_asset_exterior",
    "register_based_footfall_available",
    "local_grievances",
    "actual_beneficiaries_served",
    "beneficiary_reporting_period",
    "women_girls_accessible",
    "divyangjan_accessible",
    "low_utilisation_reason",
    "beneficiary_improvement_action",
    "issue_reported",
    "issue_category",
    "issue_severity",
    "issue_responsible_agency",
    "issue_corrective_action",
    "issue_evidence_reference",
    "operational_days_per_week",
    "equipment_furniture_operational",
    "asset_adequately_staffed",
    "handover_date",
    "handover_document_available",
    "handover_pending_reason",
    "maintenance_funding_available",
    "maintenance_responsible_agency",
    "operational_constraints",
    "permanent_bilingual_board",
]);
const WEB_QUESTION_OVERRIDES = new Map([
    [
        "asset_present",
        {
            questionText:
                "1. Is the asset present at the sanctioned location and identifiable as a PMJVK asset?",
        },
    ],
    [
        "construction_completed",
        {
            questionText: "2. Is the construction of the asset completed?",
            inputType: "YES_NO",
            options: [],
        },
    ],
    [
        "work_in_progress",
        {
            questionText: "3(a). If not completed, is work in progress at site?",
            visibleWhen: {
                questionKey: "construction_completed",
                equals: "NO",
            },
        },
    ],
    [
        "beneficiary_catchment_matches",
        {
            questionText:
                "10. Does beneficiary catchment match the approved minority concentration area / MCB / MCT?",
        },
    ],
    [
        "register_based_footfall_count",
        {
            questionText:
                "11. Register-based average footfall (if available) — Total",
            isRequired: false,
            visibleWhen: null,
            displayOrder: 3,
        },
    ],
    [
        "community_feedback_video_captured",
        {
            questionText:
                "12. Are remarks from end-users / community representatives captured through videos with identity established?",
            displayOrder: 6,
        },
    ],
    [
        "community_feedback_video_count",
        {
            questionText: "Number of videos captured (0–5)",
            maxValue: 5,
            displayOrder: 7,
        },
    ],
    [
        "community_feedback_video",
        {
            questionText: "Upload end-user videos",
            isRequired: false,
            multiple: true,
            maxFiles: 5,
            displayOrder: 8,
        },
    ],
    [
        "brief_remarks",
        {
            questionText: "Brief remarks, if any",
        },
    ],
    [
        "issue_requiring_attention",
        {
            questionText:
                "Issues requiring Ministry / State Government attention, if any",
            isRequired: false,
            visibleWhen: null,
        },
    ],
    [
        "photo_front_board",
        {
            questionText: "Front view with board",
            isRequired: false,
            visibleWhen: null,
            displayOrder: 2,
        },
    ],
    [
        "photo_interior",
        {
            questionText: "Interior",
            isRequired: false,
            visibleWhen: null,
            displayOrder: 3,
        },
    ],
    [
        "photo_utility_block",
        {
            questionText: "Utility block",
            isRequired: false,
            visibleWhen: null,
            displayOrder: 4,
        },
    ],
    [
        "photo_interaction",
        {
            questionText: "Interaction",
            isRequired: false,
            visibleWhen: null,
            displayOrder: 5,
        },
    ],
    [
        "quality_civil_work",
        {
            questionText: "4(a). Quality of the civil work",
            inputType: "RADIO",
            options: ["Satisfactory", "Marginal", "Unsatisfactory"],
        },
    ],
    [
        "quality_finishes_fixtures",
        {
            questionText: "4(b). Finishes, fixtures and fittings",
            inputType: "RADIO",
            options: ["Satisfactory", "Marginal", "Unsatisfactory"],
        },
    ],
    [
        "quality_basic_utilities_accessibility",
        {
            questionText: "4(c). Provision of basic utilities",
            inputType: "RADIO",
            options: ["Satisfactory", "Marginal", "Unsatisfactory"],
        },
    ],
    [
        "sanctioned_cost",
        {
            questionText: "5. Sanctioned Cost (₹ lakh)",
        },
    ],
    [
        "total_funds_released_to_agency",
        {
            questionText: "Total funds released (₹ lakh)",
        },
    ],
    [
        "expenditure_in_line_with_work",
        {
            questionText:
                "6. As per records shown, is expenditure broadly in line with work done at site?",
        },
    ],
    [
        "idle_machinery_material_or_unspent_balance",
        {
            questionText:
                "7. Is there idle machinery, material dumping or unspent balance reported on-site?",
        },
    ],
    [
        "formally_handed_over",
        {
            questionText:
                "8. Has the asset been formally handed over to the line department?",
        },
    ],
    [
        "utility_functional",
        {
            questionText: "9. Is the utility functional?",
        },
    ],
    [
        "used_for_sanctioned_purpose",
        {
            questionText: "9(d). Is the asset utilised for the sanctioned purpose?",
        },
    ],
    [
        "workmanship_rating",
        {
            questionText: "Workmanship rating",
            inputType: "RADIO",
            options: ["Excellent", "Good", "Average"],
        },
    ],
]);

const ACTIVE_QUESTION_KEYS_BY_SECTION = new Map([
    [
        "PHYSICAL_PROGRESS",
        new Set([
            "asset_present",
            "construction_completed",
            "work_in_progress",
            "tentative_completion_date",
            "current_milestone",
            "bottleneck_identification",
        ]),
    ],
    [
        "QUALITY_AND_SAFETY",
        new Set([
            "quality_civil_work",
            "quality_finishes_fixtures",
            "quality_basic_utilities_accessibility",
            "quality_basic_utilities_photo",
            "display_board_quality",
            "display_board_photo",
        ]),
    ],
    [
        "FINANCIAL_PROGRESS",
        new Set([
            "sanctioned_cost",
            "total_funds_released_to_agency",
            "expenditure_in_line_with_work",
            "idle_machinery_material_or_unspent_balance",
        ]),
    ],
    [
        "UTILISATION_AND_HANDOVER",
        new Set([
            "formally_handed_over",
            "utility_functional",
            "used_for_sanctioned_purpose",
            "workmanship_rating",
        ]),
    ],
    [
        "BENEFICIARY_COVERAGE",
        new Set([
            "beneficiary_catchment_matches",
            "register_based_footfall_count",
            "register_based_footfall_female",
            "register_based_footfall_minority",
            "community_feedback_video_captured",
            "community_feedback_video_count",
            "community_feedback_video",
        ]),
    ],
    [
        "REMARKS",
        new Set(["brief_remarks", "issue_requiring_attention"]),
    ],
    [
        "GEO_TAGGING",
        new Set([
            "photo_front_board",
            "photo_interior",
            "photo_utility_block",
            "photo_interaction",
            "joint_site_visit_confirmation",
            "visit_date",
            "signed_stamped_report",
        ]),
    ],
]);

const UPDATED_PHYSICAL_PROGRESS_QUESTIONS = [
    {
        questionKey: "tentative_completion_date",
        section: "PHYSICAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Physical Progress",
        questionText: "3(b). Tentative Date of Completion",
        inputType: "DATE",
        isRequired: true,
        visibleWhen: {
            questionKey: "construction_completed",
            equals: "NO",
        },
        sectionOrder: 2,
        displayOrder: 4,
        introducedInVersion: 6,
        options: [],
        isActive: true,
    },
    {
        questionKey: "current_milestone",
        section: "PHYSICAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Physical Progress",
        questionText: "3(c). Current milestone",
        inputType: "RADIO",
        options: [
            "Foundation",
            "Plinth Level",
            "Superstructure",
            "Roofing",
            "Finishing & MEP",
        ],
        isRequired: true,
        visibleWhen: {
            questionKey: "construction_completed",
            equals: "NO",
        },
        sectionOrder: 2,
        displayOrder: 5,
        introducedInVersion: 6,
        isActive: true,
    },
    {
        questionKey: "bottleneck_identification",
        section: "PHYSICAL_PROGRESS",
        sectionLabel: "B. Questionnaire - Physical Progress",
        questionText: "3(d). Bottleneck identification",
        inputType: "RADIO",
        options: [
            "Land dispute",
            "Forest clearance",
            "Delay in State Share release",
            "Agency cash flow",
            "Contractor dispute",
            "Scope revision",
            "No Delay",
        ],
        isRequired: true,
        visibleWhen: {
            questionKey: "construction_completed",
            equals: "NO",
        },
        sectionOrder: 2,
        displayOrder: 6,
        introducedInVersion: 6,
        isActive: true,
    },
];

// Reuse the migration seed data so the officer questionnaire cannot drift.
const FIXED_QUESTIONS = [...QUESTIONS, ...MEDIA_QUESTIONS]
    .filter((question) => !RETIRED_WEB_QUESTION_KEYS.has(question.questionKey))
    .filter((question) => question.questionKey !== "visit_date")
    .filter(
        (question) =>
            !ACTIVE_QUESTION_KEYS_BY_SECTION.has(question.section) ||
            ACTIVE_QUESTION_KEYS_BY_SECTION
                .get(question.section)
                .has(question.questionKey)
    )
    .map((question) => {
        const override = WEB_QUESTION_OVERRIDES.get(question.questionKey) || {};
        return {
            ...question,
            ...override,
            options: [...(override.options ?? question.options ?? [])],
            visibleWhen: Object.hasOwn(override, "visibleWhen")
                ? override.visibleWhen
                    ? { ...override.visibleWhen }
                    : null
                : question.visibleWhen
                  ? { ...question.visibleWhen }
                  : null,
            isActive: true,
        };
    })
    .concat(UPDATED_PHYSICAL_PROGRESS_QUESTIONS)
    .concat([
        {
            questionKey: "joint_site_visit_confirmation",
            section: "GEO_TAGGING",
            sectionLabel: "B. Questionnaire - Geo-tagged Photos",
            questionText:
                "I confirm that the observations above were recorded based on the site visit and information provided by the implementing agency, and that the report will bear the joint signatures of the inspecting officer and District Nodal Officer.",
            inputType: "CHECKBOX",
            isRequired: true,
            sectionOrder: 8,
            displayOrder: 6,
            introducedInVersion: 9,
            options: [],
            isActive: true,
        },
        {
            questionKey: "visit_date",
            section: "GEO_TAGGING",
            sectionLabel: "B. Questionnaire - Geo-tagged Photos",
            questionText: "Date of visit",
            inputType: "DATE",
            isRequired: true,
            sectionOrder: 8,
            displayOrder: 7,
            introducedInVersion: 9,
            options: [],
            isActive: true,
        },
        {
            questionKey: "signed_stamped_report",
            section: "GEO_TAGGING",
            sectionLabel: "B. Questionnaire - Geo-tagged Photos",
            questionText: "Upload signed & stamped report",
            inputType: "PDF",
            isRequired: true,
            maxFiles: 1,
            accept: "application/pdf,.pdf",
            sectionOrder: 8,
            displayOrder: 8,
            introducedInVersion: 9,
            options: [],
            isActive: true,
        },
        {
            questionKey: "register_based_footfall_female",
            section: "BENEFICIARY_COVERAGE",
            sectionLabel:
                "B. Questionnaire - Beneficiary Coverage & Catchment Area",
            questionText: "Female",
            inputType: "NUMBER",
            isRequired: false,
            sectionOrder: 6,
            displayOrder: 4,
            introducedInVersion: 8,
            options: [],
            isActive: true,
        },
        {
            questionKey: "register_based_footfall_minority",
            section: "BENEFICIARY_COVERAGE",
            sectionLabel:
                "B. Questionnaire - Beneficiary Coverage & Catchment Area",
            questionText: "Minority",
            inputType: "NUMBER",
            isRequired: false,
            sectionOrder: 6,
            displayOrder: 5,
            introducedInVersion: 8,
            options: [],
            isActive: true,
        },
        {
            questionKey: "quality_basic_utilities_photo",
            section: "QUALITY_AND_SAFETY",
            sectionLabel: "B. Questionnaire - Quality & Safety Assessment",
            questionText: "Basic utilities photograph",
            inputType: "PHOTO",
            isRequired: false,
            sectionOrder: 3,
            displayOrder: 4,
            introducedInVersion: 7,
            options: [],
            isActive: true,
        },
        {
            questionKey: "display_board_quality",
            section: "QUALITY_AND_SAFETY",
            sectionLabel: "B. Questionnaire - Quality & Safety Assessment",
            questionText:
                "4(d). Permanent bilingual PMJVK display board",
            inputType: "RADIO",
            options: ["Satisfactory", "Marginal", "Unsatisfactory"],
            isRequired: true,
            sectionOrder: 3,
            displayOrder: 5,
            introducedInVersion: 7,
            isActive: true,
        },
        {
            questionKey: "display_board_photo",
            section: "QUALITY_AND_SAFETY",
            sectionLabel: "B. Questionnaire - Quality & Safety Assessment",
            questionText: "PMJVK display board photograph",
            inputType: "PHOTO",
            isRequired: false,
            sectionOrder: 3,
            displayOrder: 6,
            introducedInVersion: 7,
            options: [],
            isActive: true,
        },
    ])
    .map((question) => ({
        ...question,
        sectionOrder:
            ({
                PHYSICAL_PROGRESS: 1,
                QUALITY_AND_SAFETY: 2,
                FINANCIAL_PROGRESS: 3,
                UTILISATION_AND_HANDOVER: 4,
                BENEFICIARY_COVERAGE: 5,
                REMARKS: 6,
                GEO_TAGGING: 7,
            })[question.section],
    }))
    .sort(
        (left, right) =>
            left.sectionOrder - right.sectionOrder ||
            left.displayOrder - right.displayOrder
    );

const getFixedQuestionSet = ({ current = 1 } = {}) => {
    const groups = new Map();
    for (const question of FIXED_QUESTIONS) {
        if (!groups.has(question.section)) {
            groups.set(question.section, {
                section: question.section,
                sectionLabel: question.sectionLabel,
                sectionOrder: question.sectionOrder,
                questions: [],
            });
        }
        groups.get(question.section).questions.push(question);
    }

    const sections = [...groups.values()];
    const currentPage = Number(current);
    if (!Number.isInteger(currentPage) || currentPage < 1) {
        throw Object.assign(new Error("current must be a positive page number"), {
            statusCode: 400,
        });
    }
    if (currentPage > sections.length) {
        throw Object.assign(
            new Error("current is beyond the last questionnaire page"),
            { statusCode: 400 }
        );
    }

    const page = paginateQuestionSections(sections, currentPage);
    return {
        questions: page.questions,
        sectionName: page.sectionName,
        sectionHeading:
            sections[currentPage - 1].section === "GEO_TAGGING"
                ? "Geo-tagged Photographs"
                : null,
        sectionDescription:
            sections[currentPage - 1].section === "GEO_TAGGING"
                ? "Photos captured in the Nigrani mobile app are displayed after synchronization."
                : null,
        sectionNotice:
            sections[currentPage - 1].section === "GEO_TAGGING"
                ? "Nigrani app synchronization is not connected in this offline version. Photographs already uploaded through the mobile app will be displayed here when connected to the portal. These photographs are view-only."
                : null,
        current: page.current,
        nextpage: page.nextpage,
        isnextlast: page.isnextlast,
        hasNextPage: page.hasNextPage,
        isLastPage: page.isLastPage,
        totalPages: page.totalPages,
    };
};

const getFixedQuestions = () =>
    FIXED_QUESTIONS.map((question) => ({
        ...question,
        options: [...question.options],
        visibleWhen: question.visibleWhen ? { ...question.visibleWhen } : null,
    }));

module.exports = { getFixedQuestionSet, getFixedQuestions };
