"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const db = require("../models");
const service = require("../services/cpoCnoFieldVisitService");
const controller = require("../controllers/cpoCnoFieldVisitController");
const { getFixedQuestions } = require("../utils/cpoCnoQuestionnaireDefinition");
const { isQuestionVisible } = require("../utils/cpoCnoQuestionValidation");

const makeResponse = () => ({
    status(statusCode) {
        this.statusCode = statusCode;
        return this;
    },
    json(body) {
        this.body = body;
        return this;
    },
});

const completeAnswers = () => {
    const answers = {
        asset_id: "project-1",
        asset_name_type: "Project name",
        state_ut_district_block_town: "State, District, Block",
        inspecting_officer_type: "CPO - Central Prabhari Officer",
        visit_date: "2026-12-16",
    };

    for (const question of getFixedQuestions()) {
        if (
            !question.isRequired ||
            ["PHOTO", "VIDEO", "PDF"].includes(question.inputType) ||
            !isQuestionVisible(question, answers) ||
            answers[question.questionKey] !== undefined
        ) {
            continue;
        }

        switch (question.inputType) {
            case "YES_NO":
                answers[question.questionKey] = "NO";
                break;
            case "CHECKBOX":
                answers[question.questionKey] = true;
                break;
            case "SELECT":
            case "RADIO":
                answers[question.questionKey] = question.options[0];
                break;
            case "MULTI_SELECT":
                answers[question.questionKey] = question.options.slice(0, 1);
                break;
            case "DATE":
                answers[question.questionKey] = "2026-12-16";
                break;
            case "NUMBER":
                answers[question.questionKey] = 0;
                break;
            case "TEXT":
            case "TEXTAREA":
                answers[question.questionKey] = "Test response";
                break;
            default:
                assert.fail(`Unexpected input type ${question.inputType}`);
        }
    }

    return answers;
};

test("questionnaire fetch response exposes the current draft inspectionId", async () => {
    const originalGetQuestionnaire = service.getAssignmentQuestionnaire;
    service.getAssignmentQuestionnaire = async () => ({
        inspectionId: "inspection-1",
        inspection: { Id: "inspection-1" },
        questions: [],
        totalPages: 7,
    });

    try {
        const response = makeResponse();
        await controller.getAssignmentQuestionnaire(
            {
                query: { id: "assignment-1", current: "1" },
                user: { userId: "officer-1" },
            },
            response
        );

        assert.equal(response.body.inspectionId, "inspection-1");
        assert.equal(response.body.totalPages, 7);
    } finally {
        service.getAssignmentQuestionnaire = originalGetQuestionnaire;
    }
});

test("draft controller preserves middleware-generated upload paths", async () => {
    const originalSaveDraft = service.saveDraft;
    let savedMediaFiles;
    service.saveDraft = async (userId, assignmentId, payload) => {
        assert.equal(userId, "officer-1");
        assert.equal(assignmentId, "assignment-1");
        savedMediaFiles = payload.mediaFiles;
        return { inspection: { Id: "inspection-1" }, replacedFilePaths: [] };
    };

    try {
        const response = makeResponse();
        await controller.createInspection(
            {
                query: { id: "assignment-1" },
                user: { userId: "officer-1" },
                body: {},
                files: [
                    {
                        path: "/uploads/cpo-cno-field-visit/report.pdf",
                        questionKey: "signed_stamped_report",
                        mediaType: "PDF",
                    },
                ],
            },
            response
        );

        assert.equal(
            savedMediaFiles[0].filePath,
            "/uploads/cpo-cno-field-visit/report.pdf"
        );
        assert.equal(response.body.success, true);
    } finally {
        service.saveDraft = originalSaveDraft;
    }
});

test("web questionnaire omits the removed asset-details section and retired answers", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const project = {
        Id: "project-1",
        projectUniqueId: "P1",
        projectName: "Project",
        financialDetails: {},
    };
    const inspection = {
        Id: "inspection-1",
        assignmentId: "assignment-1",
        status: "DRAFT",
        questionnaireSnapshot: { version: 7 },
        answers: {
            cpo_name_designation: "Legacy officer, designation",
            inspection_mode: "DESK",
            asset_category: "Legacy category",
            approved_cost: 100,
        },
        photos: [],
        setDataValue(key, value) {
            this[key] = value;
        },
        async update(values) {
            Object.assign(this, values);
            return this;
        },
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        name: "Officer",
        designation: "CPO",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async () => ({
        Id: "assignment-1",
        userId: "officer-1",
        projectId: "project-1",
        project,
    });
    db.cpoCnoInspections.findOne = async () => inspection;

    try {
        const questionnaire = await service.getAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 1 }
        );

        assert.equal(questionnaire.questionnaireVersion, 9);
        assert.equal(
            questionnaire.questions.some(
                (question) => question.section === "ASSET_DETAILS"
            ),
            false
        );
        assert.equal(
            questionnaire.questions.some(
                (question) => question.questionKey === "inspecting_officer_type"
            ),
            false
        );
        assert.equal(
            Object.hasOwn(questionnaire.inspection.answers, "inspection_mode"),
            false
        );
        assert.equal(
            Object.hasOwn(
                questionnaire.inspection.answers,
                "cpo_name_designation"
            ),
            false
        );
        assert.equal(
            Object.hasOwn(questionnaire.inspection.answers, "asset_category"),
            false
        );
        assert.equal(
            Object.hasOwn(questionnaire.inspection.answers, "approved_cost"),
            false
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("quality photo questions show read-only project photos or the offline-file fallback", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const originalProjectUnitFindAll = db.projectUnitDetails.findAll;
    const originalAttachmentsFindAll = db.attachments.findAll;
    const project = {
        Id: "project-1",
        projectUniqueId: "P1",
        projectName: "Project",
        financialDetails: {
            totalCostApproved: 15000000,
            total_central_release: 100,
            total_state_release: 50,
        },
    };
    const inspection = {
        Id: "inspection-1",
        assignmentId: "assignment-1",
        questionnaireSnapshot: { version: 9 },
        answers: {},
        photos: [],
        setDataValue(key, value) {
            this[key] = value;
        },
        async update(values) {
            Object.assign(this, values);
            return this;
        },
    };
    let existingAttachments = [
        {
            Id: "record-photo",
            entityId: "unit-1",
            entityType: "PROJECT_UNIT_IMAGE",
            attachmentType: "PHOTO1",
            path: "https://example.test/record-photo.jpg",
            lat: 1,
            lng: 2,
            createdAt: "2026-12-16T10:00:00.000Z",
        },
    ];
    db.users.findByPk = async () => ({
        Id: "officer-1",
        name: "Officer",
        designation: "CPO",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async () => ({
        Id: "assignment-1",
        userId: "officer-1",
        projectId: "project-1",
        project,
    });
    db.cpoCnoInspections.findOne = async () => inspection;
    db.projectUnitDetails.findAll = async () => [{ Id: "unit-1" }];
    db.attachments.findAll = async () => existingAttachments;

    try {
        let questionnaire = await service.getAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 2 }
        );
        for (const questionKey of [
            "quality_basic_utilities_photo",
            "display_board_photo",
        ]) {
            const photoQuestion = questionnaire.questions.find(
                (question) => question.questionKey === questionKey
            );
            assert.equal(photoQuestion.disabled, true);
            assert.equal(
                photoQuestion.referencePhotoLabel,
                "Photo from existing records (when available)"
            );
            assert.equal(
                photoQuestion.answer[0].filePath,
                existingAttachments[0].path
            );
            assert.equal(photoQuestion.answer[0].source, "PROJECT_RECORD");
            assert.equal(photoQuestion.emptyStateText, null);
        }

        questionnaire = await service.getAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 3 }
        );
        assert.equal(
            questionnaire.questions.find(
                (question) => question.questionKey === "sanctioned_cost"
            ).answer,
            150
        );
        assert.equal(
            questionnaire.questions.find(
                (question) =>
                    question.questionKey === "total_funds_released_to_agency"
            ).answer,
            150
        );

        existingAttachments = [];
        questionnaire = await service.getAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 2 }
        );
        for (const questionKey of [
            "quality_basic_utilities_photo",
            "display_board_photo",
        ]) {
            const photoQuestion = questionnaire.questions.find(
                (question) => question.questionKey === questionKey
            );
            assert.deepEqual(photoQuestion.answer, []);
            assert.equal(
                photoQuestion.emptyStateText,
                "No photograph available in this offline file"
            );
        }

        inspection.photos = [
            {
                Id: "nigrani-front-board",
                questionKey: "photo_front_board",
                photoType: "FRONT_BOARD",
                mediaType: "PHOTO",
                filePath: "uploads/nigrani-front-board.jpg",
            },
        ];
        questionnaire = await service.getAssignmentQuestionnaire(
            "officer-1",
            "assignment-1",
            { current: 7 }
        );
        assert.equal(questionnaire.sectionHeading, "Geo-tagged Photographs");
        assert.equal(
            questionnaire.sectionDescription,
            "Photos captured in the Nigrani mobile app are displayed after synchronization."
        );
        assert.match(
            questionnaire.sectionNotice,
            /Nigrani app synchronization is not connected in this offline version/
        );
        const frontBoard = questionnaire.questions.find(
            (question) => question.questionKey === "photo_front_board"
        );
        assert.equal(frontBoard.disabled, true);
        assert.equal(
            frontBoard.referencePhotoLabel,
            "Nigrani mobile app photos (view-only)"
        );
        assert.equal(
            frontBoard.answer[0].filePath,
            "uploads/nigrani-front-board.jpg"
        );
        assert.deepEqual(questionnaire.requiredPhotoTypes, []);
        const interior = questionnaire.questions.find(
            (question) => question.questionKey === "photo_interior"
        );
        assert.deepEqual(interior.answer, []);
        assert.equal(
            interior.emptyStateText,
            "No photograph available in this offline file"
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
        db.projectUnitDetails.findAll = originalProjectUnitFindAll;
        db.attachments.findAll = originalAttachmentsFindAll;
    }
});

test("existing-record photo answers cannot be changed through draft answers", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const inspection = {
        Id: "inspection-1",
        assignmentId: "assignment-1",
        userId: "officer-1",
        status: "DRAFT",
        questionnaireSnapshot: { version: 9 },
        answers: {},
        photos: [],
        async update() {
            assert.fail("Read-only photo answers must not be saved");
        },
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async () => ({
        Id: "assignment-1",
        userId: "officer-1",
        projectId: "project-1",
        project: { Id: "project-1", financialDetails: {} },
    });
    db.cpoCnoInspections.findOne = async () => inspection;

    try {
        await assert.rejects(
            service.saveAnswers("officer-1", "inspection-1", {
                quality_basic_utilities_photo: [
                    { filePath: "https://example.test/record-photo.jpg" },
                ],
            }),
            /This answer is populated automatically and cannot be changed/
        );
        await assert.rejects(
            service.saveAnswers("officer-1", "inspection-1", {
                community_feedback_video_count: 6,
            }),
            /Number of videos captured \(0–5\): The number cannot exceed 5/
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("web submit skips hidden follow-ups and accepts view-only geo photos", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const answers = completeAnswers();
    answers.construction_completed = "YES";
    answers.geotagged_photos_taken = "YES";
    answers.community_feedback_video_captured = "YES";
    answers.community_feedback_video_count = 0;
    delete answers.work_in_progress;
    delete answers.tentative_completion_date;
    delete answers.current_milestone;
    delete answers.bottleneck_identification;
    const inspection = {
        Id: "inspection-1",
        userId: "officer-1",
        status: "DRAFT",
        questionnaireSnapshot: { version: 9 },
        answers,
        photos: [
            {
                questionKey: "signed_stamped_report",
                mediaType: "PDF",
                filePath: "/uploads/signed-report.pdf",
            },
        ],
        async update() {
            this.status = "SUBMITTED";
            return this;
        },
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoInspections.findOne = async () => inspection;

    try {
        const submitted = await service.submitInspection(
            "officer-1",
            "inspection-1"
        );
        assert.equal(submitted.status, "SUBMITTED");
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("web final submission requires confirmation and a signed report PDF", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const answers = completeAnswers();
    answers.joint_site_visit_confirmation = false;
    const inspection = {
        Id: "inspection-1",
        userId: "officer-1",
        status: "DRAFT",
        questionnaireSnapshot: { version: 9 },
        answers,
        photos: [
            {
                questionKey: "signed_stamped_report",
                mediaType: "PDF",
                filePath: "/uploads/signed-report.pdf",
            },
        ],
        async update() {
            assert.fail("Invalid final-submission details must not submit");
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
            service.submitInspection("officer-1", "inspection-1"),
            /This confirmation must be checked/
        );

        inspection.answers.joint_site_visit_confirmation = true;
        inspection.photos = [];
        await assert.rejects(
            service.submitInspection("officer-1", "inspection-1"),
            /Upload signed & stamped report: Upload a file/
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("web end-user video count is capped and must match uploaded videos", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const answers = completeAnswers();
    answers.community_feedback_video_captured = "YES";
    answers.community_feedback_video_count = 6;
    const inspection = {
        Id: "inspection-1",
        userId: "officer-1",
        status: "DRAFT",
        questionnaireSnapshot: { version: 9 },
        answers,
        photos: [
            {
                questionKey: "signed_stamped_report",
                mediaType: "PDF",
                filePath: "/uploads/signed-report.pdf",
            },
        ],
        async update() {
            assert.fail("Invalid video counts must not submit");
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
            service.submitInspection("officer-1", "inspection-1"),
            /Number of videos captured \(0–5\): The number cannot exceed 5/
        );

        inspection.answers.community_feedback_video_count = 1;
        await assert.rejects(
            service.submitInspection("officer-1", "inspection-1"),
            /Upload exactly 1 end-user videos to match the reported count/
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("web rejects more than five end-user video uploads", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const inspection = {
        Id: "inspection-1",
        assignmentId: "assignment-1",
        userId: "officer-1",
        status: "DRAFT",
        questionnaireSnapshot: { version: 8 },
        answers: {},
        photos: [],
        async update(values) {
            Object.assign(this, values);
            return this;
        },
    };
    db.users.findByPk = async () => ({
        Id: "officer-1",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async () => ({
        Id: "assignment-1",
        userId: "officer-1",
        projectId: "project-1",
        project: { Id: "project-1", financialDetails: {} },
    });
    db.cpoCnoInspections.findOne = async () => inspection;

    try {
        await assert.rejects(
            service.saveDraft("officer-1", "assignment-1", {
                answers: { community_feedback_video_captured: "YES" },
                mediaFiles: Array.from({ length: 6 }, () => ({
                    questionKey: "community_feedback_video",
                })),
            }),
            /Upload no more than 5 files/
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("web draft saves the signed report as PDF media", async () => {
    const originals = {
        userFindByPk: db.users.findByPk,
        assignmentFindOne: db.cpoCnoProjectAssignments.findOne,
        inspectionFindOne: db.cpoCnoInspections.findOne,
        transaction: db.sequelize.transaction,
        photoFindAll: db.cpoCnoInspectionPhotos.findAll,
        photoBulkCreate: db.cpoCnoInspectionPhotos.bulkCreate,
        photoDestroy: db.cpoCnoInspectionPhotos.destroy,
    };
    const inspection = {
        Id: "inspection-1",
        assignmentId: "assignment-1",
        userId: "officer-1",
        status: "DRAFT",
        questionnaireSnapshot: { version: 9 },
        answers: {},
        photos: [],
        setDataValue(key, value) {
            this[key] = value;
        },
        async update(values) {
            Object.assign(this, values);
            return this;
        },
    };
    let insertedMedia = [];
    db.users.findByPk = async () => ({
        Id: "officer-1",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async () => ({
        Id: "assignment-1",
        userId: "officer-1",
        projectId: "project-1",
        project: { Id: "project-1", financialDetails: {} },
    });
    db.cpoCnoInspections.findOne = async () => inspection;
    db.sequelize.transaction = async () => ({
        async commit() {},
        async rollback() {},
    });
    db.cpoCnoInspectionPhotos.findAll = async () => [];
    db.cpoCnoInspectionPhotos.bulkCreate = async (rows) => {
        insertedMedia = rows;
        return rows;
    };
    db.cpoCnoInspectionPhotos.destroy = async () => 0;

    try {
        await service.saveDraft("officer-1", "assignment-1", {
            answers: {
                joint_site_visit_confirmation: true,
                visit_date: "2026-12-16",
            },
            mediaFiles: [
                {
                    questionKey: "signed_stamped_report",
                    mimetype: "application/pdf",
                    originalname: "signed-report.pdf",
                    path: "/uploads/signed-report.pdf",
                    filePath: "/uploads/signed-report.pdf",
                },
            ],
        });

        assert.equal(insertedMedia.length, 1);
        assert.equal(insertedMedia[0].questionKey, "signed_stamped_report");
        assert.equal(insertedMedia[0].mediaType, "PDF");
    } finally {
        db.users.findByPk = originals.userFindByPk;
        db.cpoCnoProjectAssignments.findOne = originals.assignmentFindOne;
        db.cpoCnoInspections.findOne = originals.inspectionFindOne;
        db.sequelize.transaction = originals.transaction;
        db.cpoCnoInspectionPhotos.findAll = originals.photoFindAll;
        db.cpoCnoInspectionPhotos.bulkCreate = originals.photoBulkCreate;
        db.cpoCnoInspectionPhotos.destroy = originals.photoDestroy;
    }
});

test("web submit upgrades version 5 drafts and requires the new questionnaire answers", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const answers = completeAnswers();
    answers.construction_completed = "Ongoing";
    answers.stipulated_completion_date = "2026-12-31";
    delete answers.tentative_completion_date;
    const inspection = {
        Id: "inspection-1",
        userId: "officer-1",
        status: "DRAFT",
        questionnaireSnapshot: { version: 5 },
        answers,
        photos: [],
        async update(values) {
            Object.assign(this, values);
            return this;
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
            service.submitInspection("officer-1", "inspection-1"),
            /3\(b\)\. Tentative Date of Completion: This answer is required/
        );
        assert.equal(inspection.questionnaireSnapshot.version, 9);
        assert.equal(inspection.answers.construction_completed, "NO");
        assert.equal(
            Object.hasOwn(inspection.answers, "stipulated_completion_date"),
            false
        );
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("assignment-based submit resolves and submits only the active user's draft", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalAssignmentFindOne = db.cpoCnoProjectAssignments.findOne;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const answers = completeAnswers();
    const inspection = {
        Id: "inspection-1",
        assignmentId: "assignment-1",
        userId: "officer-1",
        status: "DRAFT",
        questionnaireSnapshot: { version: 2 },
        answers,
        photos: [],
        async update(values) {
            Object.assign(this, values);
            return this;
        },
    };

    db.users.findByPk = async () => ({
        Id: "officer-1",
        isActive: true,
        role: { name: "CPO" },
    });
    db.cpoCnoProjectAssignments.findOne = async ({ where }) => {
        assert.deepEqual(where, {
            Id: "assignment-1",
            userId: "officer-1",
            isActive: true,
            status: "ASSIGNED",
        });
        return { Id: "assignment-1", projectId: "project-1", project: {} };
    };
    db.cpoCnoInspections.findOne = async ({ where }) => {
        if (where.assignmentId) {
            assert.deepEqual(where, {
                assignmentId: "assignment-1",
                userId: "officer-1",
            });
            return { Id: inspection.Id };
        }
        assert.deepEqual(where, {
            Id: inspection.Id,
            userId: "officer-1",
        });
        return inspection;
    };

    try {
        const submitted = await service.submitInspectionByAssignment(
            "officer-1",
            "assignment-1"
        );
        assert.equal(submitted.Id, "inspection-1");
        assert.equal(submitted.status, "SUBMITTED");
    } finally {
        db.users.findByPk = originalUserFindByPk;
        db.cpoCnoProjectAssignments.findOne = originalAssignmentFindOne;
        db.cpoCnoInspections.findOne = originalInspectionFindOne;
    }
});

test("assignmentId in the static submit body keeps its existing behavior", async () => {
    const originalStaticSubmit = service.submitStaticInspection;
    const originalAssignmentSubmit = service.submitInspectionByAssignment;
    let staticSubmitCalled = false;
    service.submitStaticInspection = async () => {
        staticSubmitCalled = true;
        return { status: "SUBMITTED" };
    };
    service.submitInspectionByAssignment = async () => {
        assert.fail("Static submit must not resolve the fixed questionnaire");
    };

    try {
        const response = makeResponse();
        await controller.submitInspection(
            {
                query: {},
                body: { assignmentId: "assignment-1", answers: { item: "YES" } },
                user: { userId: "officer-1" },
            },
            response
        );
        assert.equal(staticSubmitCalled, true);
        assert.equal(response.body.success, true);
    } finally {
        service.submitStaticInspection = originalStaticSubmit;
        service.submitInspectionByAssignment = originalAssignmentSubmit;
    }
});

test("assignmentId in the submit query uses the fixed questionnaire draft", async () => {
    const originalStaticSubmit = service.submitStaticInspection;
    const originalAssignmentSubmit = service.submitInspectionByAssignment;
    let submittedAssignmentId;
    service.submitStaticInspection = async () => {
        assert.fail("Query-based fixed submit must not use the static flow");
    };
    service.submitInspectionByAssignment = async (_userId, assignmentId) => {
        submittedAssignmentId = assignmentId;
        return { status: "SUBMITTED" };
    };

    try {
        const response = makeResponse();
        await controller.submitInspection(
            {
                query: { assignmentId: "assignment-1" },
                body: {},
                user: { userId: "officer-1" },
            },
            response
        );
        assert.equal(submittedAssignmentId, "assignment-1");
        assert.equal(response.body.success, true);
    } finally {
        service.submitStaticInspection = originalStaticSubmit;
        service.submitInspectionByAssignment = originalAssignmentSubmit;
    }
});
