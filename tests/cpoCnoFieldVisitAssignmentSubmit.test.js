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
            question.inputType === "PHOTO" ||
            question.inputType === "VIDEO" ||
            !isQuestionVisible(question, answers) ||
            answers[question.questionKey] !== undefined
        ) {
            continue;
        }

        switch (question.inputType) {
            case "YES_NO":
                answers[question.questionKey] = "NO";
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
        totalPages: 8,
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
        assert.equal(response.body.totalPages, 8);
    } finally {
        service.getAssignmentQuestionnaire = originalGetQuestionnaire;
    }
});

test("web questionnaire prefills the role radio and omits retired draft answers", async () => {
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
        questionnaireSnapshot: { version: 3 },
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
            "assignment-1"
        );
        const officerType = questionnaire.questions.find(
            (question) => question.questionKey === "inspecting_officer_type"
        );

        assert.equal(questionnaire.questionnaireVersion, 3);
        assert.equal(
            officerType.answer,
            "CPO - Central Prabhari Officer"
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

test("web submit requires implementing-officer details only when presence is YES", async () => {
    const originalUserFindByPk = db.users.findByPk;
    const originalInspectionFindOne = db.cpoCnoInspections.findOne;
    const answers = completeAnswers();
    answers.implementing_agency_officer_present = "YES";
    const inspection = {
        Id: "inspection-1",
        userId: "officer-1",
        status: "DRAFT",
        questionnaireSnapshot: { version: 4 },
        answers,
        photos: [],
        async update() {
            assert.fail("Incomplete conditional answers must not submit");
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
            /Name of implementing agency officer: This answer is required/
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
