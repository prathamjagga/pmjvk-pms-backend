"use strict";

const db = require("../models");
const { Op } = require("sequelize");
const { genrateUUI } = require("../utils/generateUniqueId");
const { APP_QUESTIONS, getAppQuestionSet } = require("../utils/cpoCnoAppQuestionnaireDefinition");
const { isVisible, validateAppAnswer } = require("../utils/cpoCnoAppQuestionnaireValidation");
const { getFixedQuestions } = require("../utils/cpoCnoQuestionnaireDefinition");

const createError = (message, statusCode = 400) =>
    Object.assign(new Error(message), { statusCode });

const isOfficerRole = (role) =>
    new Set(["CPO", "CNO", "CPO/CNO"]).has(String(role?.name || "").trim().toUpperCase()) ||
    new Set(["CPO", "CNO", "CPO/CNO"]).has(String(role?.label || "").trim().toUpperCase());

const requireOfficer = async (userId) => {
    const user = await db.users.findByPk(userId, {
        include: [{ model: db.roles, as: "role", attributes:["Id","name","label"], required:false }],
    });
    if (!user || user.isActive === false) throw createError("CPO/CNO user not found or inactive", 404);
    if (!isOfficerRole(user.role)) throw createError("CPO/CNO officer access required", 403);
    return user;
};

const getOwnedAssignment = async (userId, assignmentId) => {
    const officer = await requireOfficer(userId);
    const assignment = await db.cpoCnoProjectAssignments.findOne({
        where: { Id:assignmentId, userId:officer.Id, isActive:true, status:"ASSIGNED" },
        include: [{ model: db.projects, as:"project", required:true }],
    });
    if (!assignment) throw createError("Active project assignment not found", 404);
    return { officer, assignment };
};

const getInitialAnswers = async (officer, assignment) => {
    const project = assignment.project;
    const location = [project?.stateName, project?.districtName, project?.blockTownName].filter(Boolean).join(", ");
    const roleName = String(officer.role?.name || officer.role?.label || "").trim().toUpperCase();
    const officerName = officer.name || [officer.firstName, officer.lastName].filter(Boolean).join(" ").trim();
    let financial = null;
    if (db.projectFinancialDetails) {
        financial = await db.projectFinancialDetails.findOne({ where:{ projectId:project.Id } });
    }
    const sanctionedCost =
        financial?.totalCostApproved ??
        financial?.totalProjectCost ??
        financial?.totalCapOutlay ??
        project?.unit_cost ??
        null;
    const fundsReleased =
        financial?.total_central_release != null || financial?.total_state_release != null
            ? Number(financial?.total_central_release || 0) + Number(financial?.total_state_release || 0)
            : null;
    return {
        asset_id: project?.projectUniqueId || project?.Id || "",
        asset_name_type: project?.projectName || "",
        state_ut_district_block_town: location,
        cpo_name_designation: [officerName, officer.designation].filter(Boolean).join(" - "),
        inspecting_officer_name: officerName,
        inspecting_officer_type: roleName === "CNO" ? "CNO - Central Nodal Officer" : "CPO - Central Prabhari Officer",
        designation: officer.designation || "",
        sanctioned_cost: sanctionedCost,
        total_funds_released: fundsReleased,
    };
};

const attachAnswers = (questions, answers, media) => {
    const mediaByQuestion = new Map();
    for (const row of media) {
        const item = typeof row.toJSON === "function" ? row.toJSON() : row;
        if (!item.questionKey) continue;
        const list = mediaByQuestion.get(item.questionKey) || [];
        list.push({
            Id:item.Id,
            filePath:item.filePath,
            originalName:item.originalName,
            mimeType:item.mimeType,
            mediaType:item.mediaType,
            latitude:item.latitude,
            longitude:item.longitude,
            capturedAt:item.capturedAt,
        });
        mediaByQuestion.set(item.questionKey, list);
    }
    return questions.map((question) =>
        question.inputType === "PHOTO"
            ? { ...question, answer: mediaByQuestion.get(question.questionKey) || null }
            : { ...question, answer: answers?.[question.questionKey] ?? null }
    );
};

const getAppAssignmentQuestionnaire = async (userId, assignmentId, { current = 1 } = {}) => {
    const { officer, assignment } = await getOwnedAssignment(userId, assignmentId);
    const questionnaire = getAppQuestionSet({ current });
    let inspection = await db.cpoCnoInspections.findOne({
        where:{ assignmentId },
        include:[{ model:db.cpoCnoInspectionPhotos, as:"photos", required:false }],
    });
    if (!inspection) {
        const initialAnswers = await getInitialAnswers(officer, assignment);
        inspection = await db.cpoCnoInspections.create({
            Id:genrateUUI(),
            assignmentId,
            userId:officer.Id,
            projectId:assignment.projectId,
            answers:initialAnswers,
            status:"DRAFT",
        });
    }
    return {
        ...questionnaire,
        questions:attachAnswers(questionnaire.questions, inspection.answers || {}, inspection.photos || []),
        inspection,
        requiredPhotoTypes: String(inspection.answers?.geotagged_photos_taken || "").toUpperCase() === "YES"
            ? ["FRONT_BOARD","INTERIOR","UTILITY_BLOCK"]
            : [],
    };
};

const getAppInspection = async (userId, inspectionId) => {
    const user = await requireOfficer(userId);
    const inspection = await db.cpoCnoInspections.findOne({
        where:{ Id:inspectionId, userId:user.Id },
        include:[{ model:db.cpoCnoInspectionPhotos, as:"photos", required:false }],
    });
    if (!inspection) throw createError("App inspection not found", 404);
    if (inspection.status !== "DRAFT") throw createError("Submitted app inspections cannot be changed", 409);
    return inspection;
};

const saveAppDraftAnswers = async (userId, assignmentId, answers) => {
    if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
        throw createError("answers must be an object keyed by questionKey");
    }
    const { officer, assignment } = await getOwnedAssignment(userId, assignmentId);
    let inspection = await db.cpoCnoInspections.findOne({ where:{ assignmentId } });
    if (!inspection) {
        const initialAnswers = await getInitialAnswers(officer, assignment);
        inspection = await db.cpoCnoInspections.create({
            Id:genrateUUI(),
            assignmentId,
            userId:officer.Id,
            projectId:assignment.projectId,
            answers:initialAnswers,
            status:"DRAFT",
        });
    }
    if (inspection.status !== "DRAFT") throw createError("Submitted app inspections cannot be changed", 409);
    const knownKeys = new Set(APP_QUESTIONS.map((question) => question.questionKey));
    for (const [key, value] of Object.entries(answers)) {
        if (!knownKeys.has(key)) throw createError(`Unknown app questionKey: ${key}`);
        const question = APP_QUESTIONS.find((item) => item.questionKey === key);
        if (question.disabled) continue;
        if (question.inputType === "YES_NO") {
            const normalized = String(value).toUpperCase();
            if (!["YES","NO"].includes(normalized)) throw createError(`${question.questionText}: Answer must be YES or NO`);
        }
        if (question.inputType === "SELECT") {
            if (!(question.options || []).includes(String(value))) throw createError(`${question.questionText}: Select a valid option`);
        }
        if (question.inputType === "DATE" && value !== "" && value !== null) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) throw createError(`${question.questionText}: A valid date is required`);
        }
    }
    await inspection.update({ answers:{ ...(inspection.answers || {}), ...answers } });
    return inspection;
};

const saveAppDraftMedia = async (userId, assignmentId, { answers, mediaFiles, mediaMetadata, removeMedia }) => {
    let inspection;
    if (answers) {
        inspection = await saveAppDraftAnswers(userId, assignmentId, answers);
    } else {
        const owned = await getOwnedAssignment(userId, assignmentId);
        inspection = await db.cpoCnoInspections.findOne({ where:{ assignmentId } });
        if (!inspection) {
            const initialAnswers = await getInitialAnswers(owned.officer, owned.assignment);
            inspection = await db.cpoCnoInspections.create({
                Id:genrateUUI(),
                assignmentId,
                userId:owned.officer.Id,
                projectId:owned.assignment.projectId,
                answers:initialAnswers,
                status:"DRAFT",
            });
        }
    }
    if (inspection.status !== "DRAFT") throw createError("Submitted app inspections cannot be changed", 409);
    const uploaded = Array.isArray(mediaFiles) ? mediaFiles : [];
    const metadata = mediaMetadata && typeof mediaMetadata === "object" ? mediaMetadata : {};
    for (const file of uploaded) {
        const question = APP_QUESTIONS.find((item) => item.questionKey === file.questionKey);
        if (!question || question.inputType !== "PHOTO") throw createError(`Question ${file.questionKey} is not an app PHOTO question`);
        if (!isVisible(question, inspection.answers || {})) throw createError(`Photo upload is not applicable: ${question.questionText}`);
        const group = metadata[file.questionKey];
        const index = uploaded.filter((item) => item.questionKey === file.questionKey).indexOf(file);
        const itemMetadata = Array.isArray(group) ? group[index] : group;
        await db.cpoCnoInspectionPhotos.create({
            Id:genrateUUI(),
            inspectionId:inspection.Id,
            photoType:question.photoType || "ADDITIONAL",
            questionKey:question.questionKey,
            mediaType:"PHOTO",
            filePath:file.filePath,
            originalName:file.originalname,
            mimeType:file.mimetype,
            latitude:itemMetadata?.latitude ?? null,
            longitude:itemMetadata?.longitude ?? null,
            capturedAt:itemMetadata?.capturedAt ? new Date(itemMetadata.capturedAt) : null,
            uploadedBy:userId,
        });
    }
    if (Array.isArray(removeMedia) && removeMedia.length) {
        for (const mediaId of removeMedia) {
            const row = await db.cpoCnoInspectionPhotos.findOne({ where:{ Id:mediaId, inspectionId:inspection.Id } });
            if (row) await row.destroy();
        }
    }
    await inspection.reload({ include:[{ model:db.cpoCnoInspectionPhotos, as:"photos", required:false }] });
    return inspection;
};

const submitAppInspection = async (userId, inspectionId) => {
    const inspection = await getAppInspection(userId, inspectionId);
    const answers = inspection.answers || {};
    for (const question of APP_QUESTIONS) {
        if (!isVisible(question, answers)) continue;
        if (question.inputType === "PHOTO") continue;
        if (question.isRequired) {
            const error = validateAppAnswer(question, answers[question.questionKey]);
            if (error) throw createError(`${question.questionText}: ${error}`);
        }
    }
    const photoKeys = new Set((inspection.photos || []).map((photo) => photo.questionKey));
    if (String(answers.quality_civil_work || "").toUpperCase() === "SATISFACTORY" && !photoKeys.has("quality_civil_work_photo")) {
        throw createError("Upload at least one image for satisfactory civil work");
    }
    if (String(answers.construction_completed || "").toUpperCase() === "YES" && !photoKeys.has("construction_completed_photo")) {
        throw createError("Upload a photo of the completed construction");
    }
    if (String(answers.quality_basic_utilities_accessibility || "").toUpperCase() === "SATISFACTORY" && !photoKeys.has("quality_basic_utilities_photo")) {
        throw createError("Upload at least one image for satisfactory basic utilities and accessibility");
    }
    if (String(answers.utility_functional || "").toUpperCase() === "YES" && !photoKeys.has("utility_functional_photo")) {
        throw createError("Upload at least one image for utility functionality");
    }
    if (String(answers.geotagged_photos_taken || "").toUpperCase() === "YES") {
        for (const key of ["photo_front_board","photo_interior","photo_utility_block"]) {
            if (!photoKeys.has(key)) throw createError(`Upload the required geo-tagged photo: ${key}`);
        }
    }
    await inspection.update({
        status:"SUBMITTED",
        submittedAt:new Date(),
        questionnaireSnapshot:[
            ...getFixedQuestions().map((question) => ({ ...question, options:[...(question.options || [])] })),
            ...APP_QUESTIONS.map((question) => ({ ...question, options:[...(question.options || [])] })),
        ],
    });
    return inspection;
};

module.exports = {
    getAppAssignmentQuestionnaire,
    requireOfficer,
    saveAppDraftAnswers,
    saveAppDraftMedia,
    submitAppInspection,
};