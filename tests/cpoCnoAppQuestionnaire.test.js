"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("../models");
const { getAppQuestionSet, APP_QUESTIONS } = require("../utils/cpoCnoAppQuestionnaireDefinition");
const { isVisible, validateAppAnswer } = require("../utils/cpoCnoAppQuestionnaireValidation");
const appService = require("../services/cpoCnoAppQuestionnaireService");
const cpoSopService = require("../services/cpoCnoSopService");
const appController = require("../controllers/cpoCnoAppQuestionnaireController");
const appRouter = require("../routes/cpoCnoAppQuestionnaire.routes");
const fieldVisitRouter = require("../routes/cpoCnoFieldVisit.routes");
const authMiddleware = require("../middlewares/authMiddleware");
const requireAdminRole = require("../middlewares/requireAdminRole");
const uploadCpoSopPdf = require("../middlewares/cpoCnoSopUpload");

test("app questionnaire has exactly four separate pages", () => {
    assert.equal(getAppQuestionSet({ current: 1 }).totalPages, 4);
    assert.equal(getAppQuestionSet({ current: 4 }).isLastPage, true);
    assert.equal(getAppQuestionSet({ current: 4 }).nextpage, null);
});

test("app submit lookup resolves the current user's assignment ID to its draft", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const inspection = {
        Id: "inspection-1",
        userId: "officer-1",
        status: "DRAFT",
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoInspections.findOne = async ({ where }) =>
        where.assignmentId === "assignment-1" ? inspection : null;
    db.cpoCnoProjectAssignments.findOne = async ({ where }) => {
        assert.deepEqual(where, {
            Id: "assignment-1",
            userId: "officer-1",
            isActive: true,
            status: "ASSIGNED",
        });
        return { Id: "assignment-1" };
    };

    try {
        const result = await appService.getAppInspection(
            "officer-1",
            "assignment-1"
        );
        assert.equal(result, inspection);
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
    }
});

test("app section labels contain only the section name", () => {
    const sectionNames = [
        "Asset Details",
        "Physical Progress",
        "Quality & Safety Assessment",
        "Geo-tagged Photos",
    ];

    sectionNames.forEach((sectionName, index) => {
        const page = getAppQuestionSet({ current: index + 1 });
        assert.equal(page.questions.every((question) => question.sectionLabel === sectionName), true);
    });
});

test("app questionnaire distinguishes multi-photo uploads from single photos", () => {
    assert.equal(
        APP_QUESTIONS.find((question) => question.questionKey === "construction_completed_photo").inputType,
        "MULTI_PHOTO"
    );
    assert.equal(
        APP_QUESTIONS.find((question) => question.questionKey === "photo_front_board").inputType,
        "PHOTO"
    );
    assert.equal(
        APP_QUESTIONS.find((question) => question.questionKey === "site_visit_video").inputType,
        "VIDEO"
    );
});

test("app page definitions contain only the requested questions", () => {
    const assetDetails = getAppQuestionSet({ current: 1 }).questions;
    assert.deepEqual(
        assetDetails.map((question) => question.questionKey),
        [
            "implementing_agency_officer_present",
            "implementing_agency_officer_name",
            "implementing_agency_officer_designation",
        ]
    );

    assert.deepEqual(
        getAppQuestionSet({ current: 2 }).questions.map((question) => question.questionKey),
        [
            "construction_completed",
            "construction_completed_photo",
            "utility_functional",
            "used_for_sanctioned_purpose",
            "work_in_progress",
            "stipulated_completion_date",
            "current_milestone",
            "bottleneck_identification",
        ]
    );
    assert.deepEqual(
        getAppQuestionSet({ current: 3 }).questions.map((question) => question.questionKey),
        ["quality_civil_work", "quality_basic_utilities_accessibility"]
    );
    assert.deepEqual(
        getAppQuestionSet({ current: 4 }).questions.map((question) => question.questionKey),
        [
            "photo_front_board",
            "photo_interior",
            "photo_utility_block",
            "site_visit_video",
        ]
    );
    const siteVisitVideo = APP_QUESTIONS.find(
        (question) => question.questionKey === "site_visit_video"
    );
    assert.equal(siteVisitVideo.inputType, "VIDEO");
    assert.equal(siteVisitVideo.isRequired, false);
    assert.equal(siteVisitVideo.multiple, false);
    assert.equal(siteVisitVideo.maxFiles, 1);
    assert.equal(siteVisitVideo.captureMode, "CAMERA");
    assert.equal(siteVisitVideo.questionText, "Site Visit Video");
    assert.equal(
        siteVisitVideo.description,
        "Record a short video showing the asset and its current condition."
    );
    assert.equal(
        APP_QUESTIONS.some(
            (question) =>
                question.questionKey === "work_in_progress" &&
                question.questionText.startsWith("3(a).")
        ),
        true
    );
    for (const removedKey of [
        "asset_id",
        "asset_name_type",
        "state_ut_district_block_town",
        "visit_date",
        "inspecting_officer_name",
        "inspecting_officer_type",
        "designation",
        "district_nodal_officer_accompanying",
        "asset_present",
        "actual_revised_completion_date",
        "milestone_progress",
        "bottleneck_causes",
        "quality_finishes_fixtures",
        "permanent_bilingual_board",
        "expenditure_in_line_with_work",
        "idle_machinery_material_or_unspent_balance",
        "formally_handed_over",
        "sanctioned_cost",
        "total_funds_released",
    ]) {
        assert.equal(APP_QUESTIONS.some((question) => question.questionKey === removedKey), false);
    }
});

test("app page one shows implementing agency officer details only for YES", () => {
    const questions = getAppQuestionSet({ current: 1 }).questions;
    const presenceQuestion = questions.find(
        (question) => question.questionKey === "implementing_agency_officer_present"
    );
    const nameQuestion = questions.find(
        (question) => question.questionKey === "implementing_agency_officer_name"
    );
    const designationQuestion = questions.find(
        (question) =>
            question.questionKey === "implementing_agency_officer_designation"
    );

    assert.equal(presenceQuestion.inputType, "YES_NO");
    assert.equal(nameQuestion.inputType, "TEXT");
    assert.equal(nameQuestion.isRequired, true);
    assert.deepEqual(nameQuestion.visibleWhen, {
        questionKey: "implementing_agency_officer_present",
        equals: "YES",
    });
    assert.equal(designationQuestion.inputType, "TEXT");
    assert.equal(designationQuestion.isRequired, true);
    assert.deepEqual(designationQuestion.visibleWhen, nameQuestion.visibleWhen);
    assert.equal(
        isVisible(nameQuestion, { implementing_agency_officer_present: "YES" }),
        true
    );
    assert.equal(
        isVisible(designationQuestion, {
            implementing_agency_officer_present: "NO",
        }),
        false
    );
});

test("app Step 2 returns conditional photo/date fields with display metadata", () => {
    const page = getAppQuestionSet({ current: 2 });
    const questionKeys = page.questions.map((question) => question.questionKey);
    const yesAnswers = { construction_completed: "YES" };
    const noAnswers = { construction_completed: "NO" };

    assert.equal(page.sectionName, "Physical Progress");
    assert.deepEqual(questionKeys, [
        "construction_completed",
        "construction_completed_photo",
        "utility_functional",
        "used_for_sanctioned_purpose",
        "work_in_progress",
        "stipulated_completion_date",
        "current_milestone",
        "bottleneck_identification",
    ]);
    assert.equal(page.questions[0].displayOrder, 1);
    assert.deepEqual(
        Object.fromEntries(
            page.questions.map(({ questionKey, displayOrder }) => [
                questionKey,
                displayOrder,
            ])
        ),
        {
            construction_completed: 1,
            construction_completed_photo: 4,
            utility_functional: 2,
            used_for_sanctioned_purpose: 3,
            work_in_progress: 5,
            stipulated_completion_date: 6,
            current_milestone: 7,
            bottleneck_identification: 8,
        }
    );
    assert.equal(questionKeys.includes("asset_present"), false);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "construction_completed_photo"), yesAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "utility_functional"), yesAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "used_for_sanctioned_purpose"), { utility_functional: "YES" }), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "used_for_sanctioned_purpose"), { utility_functional: "NO" }), false);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "work_in_progress"), noAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "stipulated_completion_date"), noAnswers), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "construction_completed_photo"), noAnswers), false);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "stipulated_completion_date"), yesAnswers), false);
    assert.equal(APP_QUESTIONS.find((q) => q.questionKey === "stipulated_completion_date").questionText, "3(b). Tentative Date of Completion");
});

test("app utility and sanctioned-purpose questions are conditional", () => {
    const quality = APP_QUESTIONS.find((q) => q.questionKey === "quality_civil_work");
    assert.deepEqual(quality.options, ["Satisfactory", "Needs Improvement", "Unsatisfactory"]);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "utility_functional"), { construction_completed:"YES" }), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "utility_functional"), { construction_completed:"NO" }), false);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "used_for_sanctioned_purpose"), { utility_functional:"YES" }), true);
    assert.equal(isVisible(APP_QUESTIONS.find((q) => q.questionKey === "used_for_sanctioned_purpose"), { utility_functional:"NO" }), false);
});

test("app geo-tagged photos are required", () => {
    for (const questionKey of ["photo_front_board", "photo_interior", "photo_utility_block"]) {
        const question = APP_QUESTIONS.find((q) => q.questionKey === questionKey);
        assert.equal(question.isRequired, true);
        assert.equal(question.requiresGeoLocation, true);
        assert.equal(isVisible(question, {}), true);
    }
});

test("app answer validation accepts YES/NO, text, valid choices and dates", () => {
    const yesNo = APP_QUESTIONS.find((q) => q.questionKey === "construction_completed");
    assert.equal(validateAppAnswer(yesNo, "YES"), null);
    assert.equal(validateAppAnswer(yesNo, "MAYBE"), "Answer must be YES or NO");
    const agencyOfficerName = APP_QUESTIONS.find(
        (q) => q.questionKey === "implementing_agency_officer_name"
    );
    assert.equal(agencyOfficerName.inputType, "TEXT");
    assert.equal(validateAppAnswer(agencyOfficerName, "Agency Officer"), null);
    const date = APP_QUESTIONS.find((q) => q.questionKey === "stipulated_completion_date");
    assert.equal(validateAppAnswer(date, "2026-12-31"), null);
    assert.equal(validateAppAnswer(date, "2026-02-30"), "A valid date is required");
    const bottlenecks = APP_QUESTIONS.find((q) => q.questionKey === "bottleneck_identification");
    assert.equal(validateAppAnswer(bottlenecks, ["Land dispute", "Agency cash flow"]), null);
    assert.equal(validateAppAnswer(bottlenecks, "Land dispute"), "Select one or more valid options");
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
    const original = appService.getAppAssignmentQuestionnaire;
    appService.getAppAssignmentQuestionnaire = async () => ({
        questions:[{ questionKey:"asset_id" }],
        sectionName:"Asset Details",
        current:1,
        nextpage:2,
        isnextlast:false,
        hasNextPage:true,
        isLastPage:false,
        totalPages:4,
        sectionDescription:null,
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
        await appController.getAssignmentQuestionnaire(
            { query:{ id:"assignment-id", current:"1" }, user:{ userId:"user-id" } },
            res
        );
    } finally {
        appService.getAppAssignmentQuestionnaire = original;
    }
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.questions, [{ questionKey:"asset_id" }]);
    assert.equal(Object.hasOwn(res.body, "data"), false);
    assert.equal(Object.hasOwn(res.body, "inspection"), false);
});

test("app questionnaire returns conditional questions with visibleWhen metadata", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const originalFinancialFindOne = db.projectFinancialDetails.findOne;
    let answers = {};
    let photos = [];
    db.users.findByPk = async () => ({
        Id: "officer-1",
        name: "Officer",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async () => ({
        Id: "assignment-1",
        projectId: "project-1",
        project: {
            Id: "project-1",
            projectUniqueId: "TEST-1",
            projectName: "Test project",
            stateName: "State",
            districtName: "District",
            blockTownName: "Block",
        },
    });
    db.cpoCnoInspections.findOne = async () => ({
        answers,
        photos,
        async update(values) {
            Object.assign(this, values);
        },
        async reload() {},
    });
    db.projectFinancialDetails.findOne = async () => null;

    try {
        const firstPage = await appService.getAppAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 1 }
        );
        const firstPageKeys = firstPage.questions.map((question) => question.questionKey);
        assert.deepEqual(firstPageKeys, [
            "implementing_agency_officer_present",
            "implementing_agency_officer_name",
            "implementing_agency_officer_designation",
        ]);

        const secondPage = await appService.getAppAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 2 }
        );
        const secondPageKeys = secondPage.questions.map((question) => question.questionKey);
        assert.deepEqual(secondPageKeys, [
            "construction_completed",
            "construction_completed_photo",
            "utility_functional",
            "used_for_sanctioned_purpose",
            "work_in_progress",
            "stipulated_completion_date",
            "current_milestone",
            "bottleneck_identification",
        ]);
        assert.equal(secondPage.questions.find((question) => question.questionKey === "construction_completed").answer, null);
        assert.deepEqual(secondPage.questions.find((question) => question.questionKey === "construction_completed_photo").answer, []);
        assert.equal(secondPage.questions.find((question) => question.questionKey === "stipulated_completion_date").answer, null);

        for (const current of [2, 3]) {
            answers = {};
            const page = await appService.getAppAssignmentQuestionnaire(
                "officer-1",
                "assignment-1",
                { current }
            );
            if (current === 2) assert.ok(page.questions.some((question) => question.visibleWhen));
        }

        const emptyGeoPage = await appService.getAppAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 4 }
        );
        assert.equal(
            emptyGeoPage.questions.find(
                (question) => question.questionKey === "photo_front_board"
            ).answer,
            null
        );
        assert.equal(
            emptyGeoPage.questions.find(
                (question) => question.questionKey === "site_visit_video"
            ).answer,
            null
        );

        answers = { construction_completed: "NO" };
        const noAnswerPage = await appService.getAppAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 2 }
        );
        const noAnswerKeys = noAnswerPage.questions.map((question) => question.questionKey);
        assert.deepEqual(noAnswerKeys, secondPageKeys);
        assert.equal(noAnswerPage.questions.find((question) => question.questionKey === "stipulated_completion_date").visibleWhen.equals, "NO");

        answers = { construction_completed: "YES" };
        const yesAnswerPage = await appService.getAppAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 2 }
        );
        const yesAnswerKeys = yesAnswerPage.questions.map((question) => question.questionKey);
        assert.deepEqual(yesAnswerKeys, secondPageKeys);
        assert.equal(yesAnswerPage.questions.find((question) => question.questionKey === "construction_completed_photo").visibleWhen.equals, "YES");

        photos = [{
            Id: "photo-1",
            questionKey: "photo_front_board",
            filePath: "/uploads/photo.jpg",
            latitude: 12.5,
            longitude: 77.5,
        }, {
            Id: "video-1",
            questionKey: "site_visit_video",
            filePath: "/uploads/site-visit.mp4",
            mediaType: "VIDEO",
        }];
        const geoPage = await appService.getAppAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 4 }
        );
        const photoQuestion = geoPage.questions.find(
            (question) => question.questionKey === "photo_front_board"
        );
        assert.equal(photoQuestion.inputType, "PHOTO");
        assert.equal(photoQuestion.requiresGeoLocation, true);
        assert.equal(photoQuestion.answer, "/uploads/photo.jpg");
        assert.equal(
            geoPage.questions.find(
                (question) => question.questionKey === "site_visit_video"
            ).answer,
            "/uploads/site-visit.mp4"
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
        db.projectFinancialDetails.findOne = originalFinancialFindOne;
    }
});

test("app draft saves submitted answers without overwriting prefilled disabled fields", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const originalFinancialFindOne = db.projectFinancialDetails.findOne;
    const inspection = {
        status: "DRAFT",
        answers: {
            asset_id: null,
            designation: null,
            implementing_agency_officer_present: "NO",
            utility_functional: "YES",
            used_for_sanctioned_purpose: "YES",
        },
        async update(values) {
            Object.assign(this, values);
        },
        async reload() {},
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        name: "Officer",
        designation: "Director",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async () => ({
        Id: "assignment-1",
        projectId: "project-1",
        project: {
            Id: "project-1",
            projectUniqueId: "PROJECT-ID",
            projectName: "Project name",
            stateName: "State",
            districtName: "District",
            blockTownName: "Block",
        },
    });
    db.cpoCnoInspections.findOne = async () => inspection;
    db.projectFinancialDetails.findOne = async () => ({
        totalCostApproved: 100,
        total_central_release: 25,
        total_state_release: 10,
    });

    try {
        const saved = await appService.saveAppDraftAnswers(
            "officer-1",
            "assignment-1",
            {
                asset_id: null,
                designation: null,
                construction_completed: "NO",
                bottleneck_identification: ["Land dispute", "Agency cash flow"],
                implementing_agency_officer_present: "YES",
                implementing_agency_officer_name: "Agency Officer",
                implementing_agency_officer_designation: "Project Manager",
            }
        );

        assert.equal(saved.answers.asset_id, "PROJECT-ID");
        assert.equal(saved.answers.designation, "Director");
        assert.equal(saved.answers.construction_completed, "NO");
        assert.equal(saved.answers.utility_functional, null);
        assert.equal(saved.answers.used_for_sanctioned_purpose, null);
        assert.deepEqual(saved.answers.bottleneck_identification, [
            "Land dispute",
            "Agency cash flow",
        ]);
        assert.equal(saved.answers.implementing_agency_officer_present, "YES");
        assert.equal(
            saved.answers.implementing_agency_officer_name,
            "Agency Officer"
        );
        assert.equal(
            saved.answers.implementing_agency_officer_designation,
            "Project Manager"
        );
        await assert.rejects(
            appService.saveAppDraftAnswers("officer-1", "assignment-1", {
                bottleneck_identification: ["Not a listed option"],
            }),
            /Select one or more valid options/
        );
        const conditionalSave = await appService.saveAppDraftAnswers(
            "officer-1",
            "assignment-1",
            {
                construction_completed: "YES",
                utility_functional: "NO",
                used_for_sanctioned_purpose: "YES",
            }
        );
        assert.equal(conditionalSave.answers.used_for_sanctioned_purpose, null);
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
        db.projectFinancialDetails.findOne = originalFinancialFindOne;
    }
});

test("app draft saves multiple photos and the optional site visit video", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const originalPhotoCreate = db.cpoCnoInspectionPhotos.create;
    const originalPhotoFindAll = db.cpoCnoInspectionPhotos.findAll;
    const originalFinancialFindOne = db.projectFinancialDetails.findOne;
    const inspection = {
        Id: "inspection-1",
        status: "DRAFT",
        answers: { construction_completed: "YES" },
        async update(values) {
            Object.assign(this, values);
        },
        async reload() {},
    };
    const savedPhotos = [];
    let existingPhotos = [];
    db.users.findByPk = async () => ({
        Id: "officer-1",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async () => ({
        Id: "assignment-1",
        projectId: "project-1",
        project: { Id: "project-1" },
    });
    db.cpoCnoInspections.findOne = async () => inspection;
    db.cpoCnoInspectionPhotos.create = async (photo) => {
        savedPhotos.push(photo);
    };
    db.cpoCnoInspectionPhotos.findAll = async () => existingPhotos;
    db.projectFinancialDetails.findOne = async () => null;

    try {
        await appService.saveAppDraftMedia("officer-1", "assignment-1", {
            mediaFiles: [
                {
                    questionKey: "construction_completed_photo",
                    filePath: "/uploads/first.jpg",
                    originalname: "first.jpg",
                    mimetype: "image/jpeg",
                },
                {
                    questionKey: "construction_completed_photo",
                    filePath: "/uploads/second.jpg",
                    originalname: "second.jpg",
                    mimetype: "image/jpeg",
                },
                {
                    questionKey: "site_visit_video",
                    filePath: "/uploads/site-visit.mp4",
                    originalname: "site-visit.mp4",
                    mimetype: "video/mp4",
                    mediaType: "VIDEO",
                },
            ],
            mediaMetadata: {},
            removeMedia: [],
        });

        assert.equal(savedPhotos.length, 3);
        assert.equal(
            savedPhotos.filter((photo) => photo.mediaType === "PHOTO").length,
            2
        );
        const savedVideo = savedPhotos.find(
            (photo) => photo.questionKey === "site_visit_video"
        );
        assert.equal(savedVideo.photoType, "SITE_VISIT_VIDEO");
        assert.equal(savedVideo.mediaType, "VIDEO");
        assert.equal(savedVideo.filePath, "/uploads/site-visit.mp4");
        assert.equal(savedVideo.mimeType, "video/mp4");
        assert.deepEqual(
            savedPhotos.map((photo) => photo.filePath),
            [
                "/uploads/first.jpg",
                "/uploads/second.jpg",
                "/uploads/site-visit.mp4",
            ]
        );

        existingPhotos = Array.from({ length: 7 }, (_, index) => ({
            Id: `existing-${index}`,
            questionKey: "construction_completed_photo",
        }));
        await assert.rejects(
            appService.saveAppDraftMedia("officer-1", "assignment-1", {
                mediaFiles: [
                    {
                        questionKey: "construction_completed_photo",
                        filePath: "/uploads/third.jpg",
                        originalname: "third.jpg",
                        mimetype: "image/jpeg",
                    },
                    {
                        questionKey: "construction_completed_photo",
                        filePath: "/uploads/fourth.jpg",
                        originalname: "fourth.jpg",
                        mimetype: "image/jpeg",
                    },
                ],
                mediaMetadata: {},
                removeMedia: [],
            }),
            /Upload no more than 8 photos/
        );
        assert.equal(savedPhotos.length, 3);

        existingPhotos = [{
            Id: "existing-video",
            questionKey: "site_visit_video",
        }];
        await assert.rejects(
            appService.saveAppDraftMedia("officer-1", "assignment-1", {
                mediaFiles: [
                    {
                        questionKey: "site_visit_video",
                        filePath: "/uploads/second-video.mp4",
                        originalname: "second-video.mp4",
                        mimetype: "video/mp4",
                        mediaType: "VIDEO",
                    },
                ],
                mediaMetadata: {},
                removeMedia: [],
            }),
            /Upload no more than 1 video/
        );
        assert.equal(savedPhotos.length, 3);
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
        db.cpoCnoInspectionPhotos.create = originalPhotoCreate;
        db.cpoCnoInspectionPhotos.findAll = originalPhotoFindAll;
        db.projectFinancialDetails.findOne = originalFinancialFindOne;
    }
});

test("app draft returns single and multiple photo answers in their expected shapes", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const originalPhotoFindAll = db.cpoCnoInspectionPhotos.findAll;
    const originalPhotoDestroy = db.cpoCnoInspectionPhotos.destroy;
    const originalPhotoBulkCreate = db.cpoCnoInspectionPhotos.bulkCreate;
    const originalFinancialFindOne = db.projectFinancialDetails.findOne;
    const inspection = {
        Id: "inspection-1",
        status: "DRAFT",
        answers: {
            construction_completed: "YES",
        },
        photos: [],
        async update(values) {
            Object.assign(this, values);
        },
        async reload() {},
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        name: "Officer",
        designation: "Director",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async () => ({
        Id: "assignment-1",
        projectId: "project-1",
        project: {
            Id: "project-1",
            projectUniqueId: "PROJECT-1",
            projectName: "Project name",
        },
    });
    db.cpoCnoInspections.findOne = async () => inspection;
    db.cpoCnoInspectionPhotos.findAll = async () => [];
    db.cpoCnoInspectionPhotos.destroy = async () => 0;
    db.cpoCnoInspectionPhotos.bulkCreate = async (rows) => {
        inspection.photos.push(...rows);
        return rows;
    };
    db.projectFinancialDetails.findOne = async () => null;

    try {
        await appService.saveAppDraftMedia("officer-1", "assignment-1", {
            answers: {
                construction_completed_photo: [
                    "https://files.example.test/uploads/cpo-cno-field-visit/2026/12/completed.jpg?token=temporary",
                ],
                photo_front_board: "/uploads/front-board.jpg",
            },
            mediaFiles: [],
            mediaMetadata: {
                photo_front_board: { latitude: 12.5, longitude: 77.5 },
            },
            removeMedia: [],
        });

        assert.deepEqual(
            inspection.photos.map((photo) => photo.filePath),
            [
                "/uploads/cpo-cno-field-visit/2026/12/completed.jpg",
                "/uploads/front-board.jpg",
            ]
        );
        assert.ok(inspection.photos.every((photo) => photo.mediaType === "PHOTO"));

        const page = await appService.getAppAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 2 }
        );
        assert.deepEqual(
            page.questions.find((question) => question.questionKey === "construction_completed_photo").answer,
            ["/uploads/cpo-cno-field-visit/2026/12/completed.jpg"]
        );
        const geoPage = await appService.getAppAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 4 }
        );
        assert.deepEqual(
            geoPage.questions.find((question) => question.questionKey === "photo_front_board").answer,
            "/uploads/front-board.jpg"
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
        db.cpoCnoInspectionPhotos.findAll = originalPhotoFindAll;
        db.cpoCnoInspectionPhotos.destroy = originalPhotoDestroy;
        db.cpoCnoInspectionPhotos.bulkCreate = originalPhotoBulkCreate;
        db.projectFinancialDetails.findOne = originalFinancialFindOne;
    }
});

test("app draft with saved multi-photos can be submitted", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const originalPhotoDestroy = db.cpoCnoInspectionPhotos.destroy;
    const originalPhotoBulkCreate = db.cpoCnoInspectionPhotos.bulkCreate;
    const originalPhotoFindAll = db.cpoCnoInspectionPhotos.findAll;
    const originalFinancialFindOne = db.projectFinancialDetails.findOne;
    const inspection = {
        Id: "inspection-1",
        userId: "officer-1",
        status: "DRAFT",
        answers: {
            asset_id: "PROJECT-1",
            asset_name_type: "Project name",
            state_ut_district_block_town: "State, District, Block",
            visit_date: "2026-12-14",
            inspecting_officer_name: "Officer",
            inspecting_officer_type: "CPO - Central Prabhari Officer",
            designation: "Director",
            implementing_agency_officer_present: "NO",
            construction_completed: "YES",
            utility_functional: "YES",
            used_for_sanctioned_purpose: "YES",
            quality_civil_work: "Marginal",
            quality_basic_utilities_accessibility: "Marginal",
        },
        photos: [
            { questionKey: "photo_front_board", latitude: 12.5, longitude: 77.5 },
            { questionKey: "photo_interior", latitude: 12.5, longitude: 77.5 },
            { questionKey: "photo_utility_block", latitude: 12.5, longitude: 77.5 },
        ],
        async update(values) {
            Object.assign(this, values);
        },
        async reload() {},
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        name: "Officer",
        designation: "Director",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async () => ({
        Id: "assignment-1",
        projectId: "project-1",
        project: {
            Id: "project-1",
            projectUniqueId: "PROJECT-1",
            projectName: "Project name",
            stateName: "State",
            districtName: "District",
            blockTownName: "Block",
        },
    });
    db.cpoCnoInspections.findOne = async () => inspection;
    db.cpoCnoInspectionPhotos.findAll = async () => inspection.photos;
    db.cpoCnoInspectionPhotos.destroy = async () => 0;
    db.cpoCnoInspectionPhotos.bulkCreate = async (photos) => {
        inspection.photos.push(...photos);
        return photos;
    };
    db.projectFinancialDetails.findOne = async () => null;

    try {
        await appService.saveAppDraftMedia("officer-1", "assignment-1", {
            answers: {
                construction_completed_photo: [
                    "/uploads/first.jpg",
                    "/uploads/second.jpg",
                ],
            },
            mediaFiles: [],
            mediaMetadata: {},
            removeMedia: [],
        });

        assert.equal(inspection.photos.length, 5);
        const submitted = await appService.submitAppInspection(
            "officer-1",
            "inspection-1"
        );
        assert.equal(submitted.status, "SUBMITTED");
        assert.equal(submitted.photos.length, 5);
        assert.equal(submitted.answers.quality_civil_work, "Needs Improvement");
        assert.equal(submitted.answers.quality_basic_utilities_accessibility, "Needs Improvement");
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
        db.cpoCnoInspectionPhotos.destroy = originalPhotoDestroy;
        db.cpoCnoInspectionPhotos.bulkCreate = originalPhotoBulkCreate;
        db.cpoCnoInspectionPhotos.findAll = originalPhotoFindAll;
        db.projectFinancialDetails.findOne = originalFinancialFindOne;
    }
});

test("app submit validates required conditional answers and snapshots only app questions", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const answers = {
        asset_id: "PROJECT-1",
        asset_name_type: "Project name",
        state_ut_district_block_town: "State, District, Block",
        visit_date: "2026-12-14",
        inspecting_officer_name: "Officer",
        inspecting_officer_type: "CPO - Central Prabhari Officer",
        designation: "Director",
        implementing_agency_officer_present: "NO",
        construction_completed: "NO",
        work_in_progress: "YES",
        stipulated_completion_date: null,
        current_milestone: "Foundation",
        bottleneck_identification: ["Land dispute", "Agency cash flow"],
        quality_civil_work: "Marginal",
        quality_basic_utilities_accessibility: "Marginal",
    };
    const inspection = {
        Id: "inspection-1",
        userId: "officer-1",
        status: "DRAFT",
        answers,
        photos: [],
        async update(values) {
            Object.assign(this, values);
        },
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoInspections.findOne = async () => inspection;

    try {
        await assert.rejects(
            appService.submitAppInspection("officer-1", "inspection-1"),
            /Tentative Date of Completion: This answer is required/
        );

        answers.stipulated_completion_date = "2026-12-31";
        await assert.rejects(
            appService.submitAppInspection("officer-1", "inspection-1"),
            /Front view with board: Upload at least one file/
        );
        inspection.photos = [
            { questionKey: "photo_front_board", latitude: true, longitude: 77.5 },
            { questionKey: "photo_interior", latitude: 12.5, longitude: 77.5 },
            { questionKey: "photo_utility_block", latitude: 12.5, longitude: 77.5 },
        ];
        await assert.rejects(
            appService.submitAppInspection("officer-1", "inspection-1"),
            /Front view with board: Valid location coordinates are required/
        );
        inspection.photos[0].latitude = 12.5;
        const submitted = await appService.submitAppInspection(
            "officer-1",
            "inspection-1"
        );
        assert.equal(submitted.status, "SUBMITTED");
        assert.equal(submitted.answers.quality_civil_work, "Needs Improvement");
        assert.deepEqual(
            submitted.questionnaireSnapshot.map((question) => question.questionKey),
            APP_QUESTIONS.map((question) => question.questionKey)
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("app submit requires agency officer details only when present is YES", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const answers = {
        asset_id: "PROJECT-1",
        asset_name_type: "Project name",
        state_ut_district_block_town: "State, District, Block",
        visit_date: "2026-12-14",
        inspecting_officer_name: "Officer",
        inspecting_officer_type: "CPO - Central Prabhari Officer",
        designation: "Director",
        implementing_agency_officer_present: "YES",
        construction_completed: "NO",
        work_in_progress: "NO",
        stipulated_completion_date: "2026-12-31",
        current_milestone: "Foundation",
        bottleneck_identification: ["No Delay"],
        quality_civil_work: "Marginal",
        quality_basic_utilities_accessibility: "Marginal",
    };
    const inspection = {
        Id: "inspection-1",
        userId: "officer-1",
        status: "DRAFT",
        answers,
        photos: [
            { questionKey: "photo_front_board", latitude: 12.5, longitude: 77.5 },
            { questionKey: "photo_interior", latitude: 12.5, longitude: 77.5 },
            { questionKey: "photo_utility_block", latitude: 12.5, longitude: 77.5 },
        ],
        async update(values) {
            Object.assign(this, values);
        },
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoInspections.findOne = async () => inspection;

    try {
        await assert.rejects(
            appService.submitAppInspection("officer-1", "inspection-1"),
            /Name of implementing agency officer: This answer is required/
        );

        answers.implementing_agency_officer_name = "Agency Officer";
        await assert.rejects(
            appService.submitAppInspection("officer-1", "inspection-1"),
            /Designation: This answer is required/
        );

        answers.implementing_agency_officer_designation = "Project Manager";
        const submitted = await appService.submitAppInspection(
            "officer-1",
            "inspection-1"
        );
        assert.equal(submitted.status, "SUBMITTED");
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("app submit accepts a complete questionnaire with every conditional YES requirement", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const answers = {
        asset_id: "PROJECT-1",
        asset_name_type: "Project name",
        state_ut_district_block_town: "State, District, Block",
        visit_date: "2026-12-14",
        inspecting_officer_name: "Officer",
        inspecting_officer_type: "CPO - Central Prabhari Officer",
        designation: "Director",
        district_nodal_officer_accompanying: "District Officer",
        implementing_agency_officer_present: "YES",
        implementing_agency_officer_name: "Agency Officer",
        implementing_agency_officer_designation: "Project Manager",
        construction_completed: "YES",
        quality_civil_work: "Satisfactory",
        quality_basic_utilities_accessibility: "Satisfactory",
        utility_functional: "YES",
        used_for_sanctioned_purpose: "YES",
    };
    const requiredPhotoQuestionKeys = [
        "construction_completed_photo",
        "photo_front_board",
        "photo_interior",
        "photo_utility_block",
    ];
    const inspection = {
        Id: "inspection-1",
        userId: "officer-1",
        status: "DRAFT",
        answers,
        photos: requiredPhotoQuestionKeys.map((questionKey) => ({
            questionKey,
            latitude: questionKey.startsWith("photo_") ? 12.5 : null,
            longitude: questionKey.startsWith("photo_") ? 77.5 : null,
        })),
        async update(values) {
            Object.assign(this, values);
        },
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoInspections.findOne = async () => inspection;

    try {
        const submitted = await appService.submitAppInspection(
            "officer-1",
            "inspection-1"
        );
        assert.equal(submitted.status, "SUBMITTED");
        assert.equal(
            submitted.questionnaireSnapshot.some(
                (question) =>
                    question.questionKey ===
                    "implementing_agency_officer_designation"
            ),
            true
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("app save controller accepts multipart bracketed question-answer fields", () => {
    const data = {
        construction_completed_photo: [
            "http://49.249.23.234/uploads/files/2026/12/completed-1.jpg",
            "http://49.249.23.234/uploads/files/2026/12/completed-2.jpg",
        ],
        construction_completed: "YES",
    };
    assert.deepEqual(appController.parseAppAnswers({ data: JSON.stringify(data) }), data);
    assert.deepEqual(appController.parseAppAnswers({ data }), data);
    assert.deepEqual(
        appController.parseAppAnswers({
            "answers[construction_completed]": "YES",
            "answers[stipulated_completion_date]": "2026-12-31",
        }),
        {
            construction_completed: "YES",
            stipulated_completion_date: "2026-12-31",
        }
    );
    assert.deepEqual(
        appController.parseAppAnswers({
            "answers[construction_completed_photo]": "[\"/uploads/completed.jpg\"]",
        }),
        {
            construction_completed_photo: ["/uploads/completed.jpg"],
        }
    );
    const rawPhotoPath = "https://files.example.test/uploads/photo-front-board.jpg";
    assert.deepEqual(
        appController.parseAppAnswers({
            "answers[photo_front_board]": rawPhotoPath,
        }),
        { photo_front_board: rawPhotoPath }
    );
    assert.deepEqual(
        appController.parseAppAnswers({
            data: { photo_front_board: rawPhotoPath },
        }),
        { photo_front_board: rawPhotoPath }
    );
    assert.deepEqual(
        appController.parseAppAnswers({
            answers: JSON.stringify({ photo_front_board: rawPhotoPath }),
        }),
        { photo_front_board: rawPhotoPath }
    );
    assert.deepEqual(
        appController.parseAppAnswers({
            "answers[construction_completed_photo]": "/uploads/completed.jpg",
        }),
        { construction_completed_photo: ["/uploads/completed.jpg"] }
    );
    assert.deepEqual(
        appController.parseAppAnswers({
            "answers[photo_front_board]": "[\"/uploads/front-board.jpg\"]",
        }),
        { photo_front_board: "/uploads/front-board.jpg" }
    );
});

test("CPO SOP view and download use the bundled PDF until it is uploaded", async () => {
    const calls = [];
    const response = {
        sendFile(filePath, options) {
            calls.push({ filePath, options });
            return this;
        },
    };
    const originalGetCpoSopDocument = cpoSopService.getCpoSopDocument;
    cpoSopService.getCpoSopDocument = async () => null;
    try {
        await appController.viewCpoSop({}, response);
        await appController.downloadCpoSop({}, response);
    } finally {
        cpoSopService.getCpoSopDocument = originalGetCpoSopDocument;
    }

    assert.equal(calls.length, 2);
    assert.equal(calls[0].filePath, calls[1].filePath);
    assert.match(calls[0].filePath, /assets[\\/]cpo-cno[\\/]/);
    assert.equal(calls[0].options.headers["Content-Type"], "application/pdf");
    assert.match(calls[0].options.headers["Content-Disposition"], /^inline;/);
    assert.match(calls[1].options.headers["Content-Disposition"], /^attachment;/);
});

test("CPO SOP routes require authentication without a CPO/CNO role guard", () => {
    const authIndex = appRouter.stack.findIndex(
        (layer) => layer.handle === authMiddleware
    );
    const viewIndex = appRouter.stack.findIndex(
        (layer) => layer.route?.path === "/sop/view"
    );
    const downloadIndex = appRouter.stack.findIndex(
        (layer) => layer.route?.path === "/sop/download"
    );

    assert.ok(authIndex >= 0);
    assert.ok(viewIndex > authIndex);
    assert.ok(downloadIndex > authIndex);
    assert.equal(appRouter.stack[viewIndex].route.stack.length, 1);
    assert.equal(appRouter.stack[downloadIndex].route.stack.length, 1);
});

test("CPO SOP upload and path routes use the CPO/CNO root, not the app path", () => {
    const rootAuthIndex = fieldVisitRouter.stack.findIndex(
        (layer) => layer.handle === authMiddleware
    );
    const uploadIndex = fieldVisitRouter.stack.findIndex(
        (layer) => layer.route?.path === "/admin/sop"
    );
    assert.ok(rootAuthIndex >= 0);
    assert.ok(uploadIndex > rootAuthIndex);
    assert.deepEqual(
        fieldVisitRouter.stack[uploadIndex].route.stack.map((layer) => layer.handle),
        [requireAdminRole, uploadCpoSopPdf, appController.uploadCpoSop]
    );

    const pathIndex = fieldVisitRouter.stack.findIndex(
        (layer) => layer.route?.path === "/sop/path"
    );
    assert.ok(pathIndex > rootAuthIndex);
    assert.equal(fieldVisitRouter.stack[pathIndex].route.stack.length, 1);
    assert.equal(
        appRouter.stack.some((layer) => layer.route?.path === "/admin/sop"),
        false
    );
    assert.equal(
        appRouter.stack.some((layer) => layer.route?.path === "/sop/path"),
        false
    );
});

test("app draft save rejects empty requests instead of returning a successful no-op", async () => {
    await assert.rejects(
        appService.saveAppDraftMedia("officer-1", "assignment-1", {
            mediaFiles: [],
            removeMedia: [],
        }),
        /Provide answers, media files, or media to remove/
    );
    await assert.rejects(
        appService.saveAppDraftMedia("officer-1", "assignment-1", {
            answers: {},
            mediaFiles: [],
            removeMedia: [],
        }),
        /Provide answers, media files, or media to remove/
    );
});