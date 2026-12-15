"use strict";

const db = require("../models");
const { Op } = require("sequelize");
const { genrateUUI } = require("../utils/generateUniqueId");
const { APP_QUESTIONS, getAppQuestionSet } = require("../utils/cpoCnoAppQuestionnaireDefinition");
const { isVisible, validateAppAnswer } = require("../utils/cpoCnoAppQuestionnaireValidation");

const isPhotoQuestion = (question) =>
    question.inputType === "PHOTO" || question.inputType === "MULTI_PHOTO";

const createError = (message, statusCode = 400) =>
    Object.assign(new Error(message), { statusCode });

const normalizePhotoPaths = (question, value) => {
    if (value === null || value === "") return [];
    if (question.inputType === "PHOTO" && typeof value === "string") {
        value = [value];
    }
    if (!Array.isArray(value)) {
        throw createError(`${question.questionText}: Photo paths must be a list`);
    }
    const maxFiles = question.multiple ? question.maxFiles || 1 : 1;
    if (value.length > maxFiles) {
        throw createError(
            `${question.questionText}: Upload no more than ${maxFiles} photos`
        );
    }
    const uniquePaths = new Set();
    return value.map((filePath) => {
        if (typeof filePath !== "string" || !filePath.trim()) {
            throw createError(
                `${question.questionText}: Each photo must have a valid file-server path`
            );
        }
        let pathValue = filePath.trim();
        if (/^https?:\/\//i.test(pathValue)) {
            try {
                pathValue = new URL(pathValue).pathname;
            } catch {
                throw createError(
                    `${question.questionText}: Each photo must have a valid file-server path`
                );
            }
        } else {
            pathValue = pathValue.split(/[?#]/, 1)[0];
        }
        const uploadsIndex = pathValue.indexOf("uploads/");
        const relativePath =
            uploadsIndex === -1
                ? ""
                : pathValue.slice(uploadsIndex + "uploads/".length);
        const segments = relativePath.split("/");
        let hasUnsafeSegment = false;
        for (const segment of segments) {
            try {
                const decodedSegment = decodeURIComponent(segment);
                if (
                    !segment ||
                    decodedSegment === "." ||
                    decodedSegment === ".." ||
                    /[\/\\\0]/.test(decodedSegment)
                ) {
                    hasUnsafeSegment = true;
                    break;
                }
            } catch {
                hasUnsafeSegment = true;
                break;
            }
        }
        if (
            !pathValue.startsWith("/") &&
            !pathValue.startsWith("uploads/") &&
            !/^https?:\/\//i.test(filePath.trim())
        ) {
            throw createError(
                `${question.questionText}: Each photo must have a valid file-server path`
            );
        }
        if (!relativePath || hasUnsafeSegment) {
            throw createError(
                `${question.questionText}: Each photo must have a valid file-server path`
            );
        }
        const canonicalPath = `/uploads/${relativePath}`;
        if (uniquePaths.has(canonicalPath)) {
            throw createError(`${question.questionText}: Duplicate photo paths are not allowed`);
        }
        uniquePaths.add(canonicalPath);
        return canonicalPath;
    });
};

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

const restoreMissingPrefilledAnswers = async (
    inspection,
    officer,
    assignment
) => {
    const answers = { ...(inspection.answers || {}) };
    const initialAnswers = await getInitialAnswers(officer, assignment);
    let changed = false;
    for (const question of APP_QUESTIONS) {
        if (!question.disabled) continue;
        const key = question.questionKey;
        if (
            answers[key] !== null &&
            answers[key] !== undefined &&
            answers[key] !== ""
        ) {
            continue;
        }
        const value = initialAnswers[key];
        if (value === null || value === undefined || value === "") continue;
        answers[key] = value;
        changed = true;
    }
    if (changed) {
        await inspection.update({ answers });
        await inspection.reload({
            include: [
                {
                    model: db.cpoCnoInspectionPhotos,
                    as: "photos",
                    required: false,
                },
            ],
        });
    }
    return inspection;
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
    return questions.map((question) => {
        if (!isPhotoQuestion(question)) {
            return { ...question, answer: answers?.[question.questionKey] ?? null };
        }

        const photoPaths = (mediaByQuestion.get(question.questionKey) || []).map(
            (item) => item.filePath
        );
        return {
            ...question,
            answer:
                question.inputType === "PHOTO"
                    ? photoPaths[0] ?? null
                    : photoPaths,
        };
    });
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
    } else if (inspection.status === "DRAFT") {
        inspection = await restoreMissingPrefilledAnswers(
            inspection,
            officer,
            assignment
        );
    }
    return {
        ...questionnaire,
        questions:attachAnswers(
            questionnaire.questions,
            inspection.answers || {},
            inspection.photos || []
        ),
        inspection,
        requiredPhotoTypes: String(inspection.answers?.geotagged_photos_taken || "").toUpperCase() === "YES"
            ? ["FRONT_BOARD","INTERIOR","UTILITY_BLOCK"]
            : [],
    };
};

const getAppInspection = async (userId, inspectionId) => {
    const user = await requireOfficer(userId);
    const include = [
        { model:db.cpoCnoInspectionPhotos, as:"photos", required:false },
    ];
    let inspection = await db.cpoCnoInspections.findOne({
        where:{ Id:inspectionId, userId:user.Id },
        include,
    });
    if (!inspection) {
        const assignment = await db.cpoCnoProjectAssignments.findOne({
            where:{
                Id:inspectionId,
                userId:user.Id,
                isActive:true,
                status:"ASSIGNED",
            },
            attributes:["Id"],
        });
        if (assignment) {
            inspection = await db.cpoCnoInspections.findOne({
                where:{ assignmentId:assignment.Id, userId:user.Id },
                include,
            });
        }
    }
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
    const answersToSave = {};
    const knownKeys = new Set(APP_QUESTIONS.map((question) => question.questionKey));
    for (const [key, value] of Object.entries(answers)) {
        if (!knownKeys.has(key)) throw createError(`Unknown app questionKey: ${key}`);
        const question = APP_QUESTIONS.find((item) => item.questionKey === key);
        if (question.disabled) continue;
        if (isPhotoQuestion(question)) {
            const hasPhotoAnswer =
                value !== undefined &&
                value !== null &&
                value !== "" &&
                !(Array.isArray(value) && value.length === 0);
            if (hasPhotoAnswer) {
                throw createError(
                    `${question.questionText}: Upload files using media_${key}`
                );
            }
            continue;
        }
        if (question.inputType === "YES_NO") {
            const normalized = String(value).toUpperCase();
            if (!["YES","NO"].includes(normalized)) throw createError(`${question.questionText}: Answer must be YES or NO`);
        }
        if (question.inputType === "SELECT" || question.inputType === "RADIO") {
            if (!(question.options || []).includes(String(value))) throw createError(`${question.questionText}: Select a valid option`);
        }
        if (question.inputType === "DATE" && value !== "" && value !== null) {
            const validationError = validateAppAnswer(question, value);
            if (validationError) throw createError(`${question.questionText}: ${validationError}`);
        }
        answersToSave[key] = value;
    }
    inspection = await restoreMissingPrefilledAnswers(
        inspection,
        officer,
        assignment
    );
    if (Object.keys(answersToSave).length > 0) {
        await inspection.update({
            answers: { ...(inspection.answers || {}), ...answersToSave },
        });
        await inspection.reload();
    }
    return inspection;
};

const saveAppDraftMedia = async (userId, assignmentId, { answers, mediaFiles, mediaMetadata, removeMedia }) => {
    const uploaded = Array.isArray(mediaFiles) ? mediaFiles : [];
    const removed = Array.isArray(removeMedia) ? removeMedia : [];
    if (
        answers !== undefined &&
        (!answers || typeof answers !== "object" || Array.isArray(answers))
    ) {
        throw createError("answers must be an object keyed by questionKey");
    }
    const answerUpdates = {};
    const photoPathAnswers = {};
    for (const [key, value] of Object.entries(answers || {})) {
        const question = APP_QUESTIONS.find((item) => item.questionKey === key);
        if (question && isPhotoQuestion(question)) {
            photoPathAnswers[key] = normalizePhotoPaths(question, value);
        } else {
            answerUpdates[key] = value;
        }
    }
    const hasAnswerEntries =
        answers !== null &&
        typeof answers === "object" &&
        !Array.isArray(answers) &&
        Object.keys(answers).length > 0;
    if (
        !hasAnswerEntries &&
        uploaded.length === 0 &&
        removed.length === 0
    ) {
        throw createError("Provide answers, media files, or media to remove");
    }

    let inspection;
    let assignmentContext;
    if (Object.keys(answerUpdates).length > 0) {
        inspection = await saveAppDraftAnswers(
            userId,
            assignmentId,
            answerUpdates
        );
    } else {
        assignmentContext = await getOwnedAssignment(userId, assignmentId);
        inspection = await db.cpoCnoInspections.findOne({ where:{ assignmentId } });
        if (!inspection) {
            const initialAnswers = await getInitialAnswers(
                assignmentContext.officer,
                assignmentContext.assignment
            );
            inspection = await db.cpoCnoInspections.create({
                Id:genrateUUI(),
                assignmentId,
                userId:assignmentContext.officer.Id,
                projectId:assignmentContext.assignment.projectId,
                answers:initialAnswers,
                status:"DRAFT",
            });
        }
    }
    if (inspection.status !== "DRAFT") throw createError("Submitted app inspections cannot be changed", 409);
    if (Object.keys(answerUpdates).length === 0) {
        inspection = await restoreMissingPrefilledAnswers(
            inspection,
            assignmentContext.officer,
            assignmentContext.assignment
        );
    }
    const uploadedQuestionKeys = new Set(uploaded.map((file) => file.questionKey));
    for (const questionKey of Object.keys(photoPathAnswers)) {
        const question = APP_QUESTIONS.find((item) => item.questionKey === questionKey);
        if (!isVisible(question, inspection.answers || {})) {
            throw createError(`Photo upload is not applicable: ${question.questionText}`);
        }
        if (uploadedQuestionKeys.has(questionKey)) {
            throw createError(
                `${question.questionText}: Provide photo paths or upload files, not both`
            );
        }
    }
    const metadata = mediaMetadata && typeof mediaMetadata === "object" ? mediaMetadata : {};
    const uploadedCountByQuestion = new Map();
    const uploadsToSave = [];
    const removedIds = new Set(removed);
    const existingPhotoCounts = new Map();
    const uploadQuestionKeys = [...uploadedQuestionKeys];
    if (uploadQuestionKeys.length > 0) {
        const existingPhotos = await db.cpoCnoInspectionPhotos.findAll({
            where: {
                inspectionId: inspection.Id,
                questionKey: { [Op.in]: uploadQuestionKeys },
            },
        });
        for (const photo of existingPhotos) {
            if (removedIds.has(photo.Id)) continue;
            existingPhotoCounts.set(
                photo.questionKey,
                (existingPhotoCounts.get(photo.questionKey) || 0) + 1
            );
        }
    }
    for (const file of uploaded) {
        const question = APP_QUESTIONS.find((item) => item.questionKey === file.questionKey);
        if (!question || !isPhotoQuestion(question)) throw createError(`Question ${file.questionKey} is not an app photo question`);
        if (!isVisible(question, inspection.answers || {})) throw createError(`Photo upload is not applicable: ${question.questionText}`);
        const fileIndex = uploadedCountByQuestion.get(file.questionKey) || 0;
        const uploadedCount = fileIndex + 1;
        uploadedCountByQuestion.set(file.questionKey, uploadedCount);
        const totalPhotoCount =
            (existingPhotoCounts.get(file.questionKey) || 0) + uploadedCount;
        if (question.multiple && totalPhotoCount > (question.maxFiles || 1)) {
            throw createError(
                `${question.questionText}: Upload no more than ${question.maxFiles || 1} photos`
            );
        }
        if (!question.multiple && totalPhotoCount > 1) {
            throw createError(`${question.questionText}: Upload only one photo`);
        }
        const group = metadata[file.questionKey];
        const itemMetadata = Array.isArray(group) ? group[fileIndex] : group;
        uploadsToSave.push({ file, question, itemMetadata });
    }

    for (const { file, question, itemMetadata } of uploadsToSave) {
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
    const pathQuestionKeys = Object.keys(photoPathAnswers);
    if (pathQuestionKeys.length > 0) {
        await db.cpoCnoInspectionPhotos.destroy({
            where: {
                inspectionId:inspection.Id,
                questionKey: { [Op.in]:pathQuestionKeys },
            },
        });
        const pathRows = pathQuestionKeys.flatMap((questionKey) => {
            const question = APP_QUESTIONS.find(
                (item) => item.questionKey === questionKey
            );
            return photoPathAnswers[questionKey].map((filePath) => ({
                Id:genrateUUI(),
                inspectionId:inspection.Id,
                photoType:question.photoType || "ADDITIONAL",
                questionKey,
                mediaType:"PHOTO",
                filePath,
                originalName:null,
                mimeType:null,
                uploadedBy:userId,
            }));
        });
        if (pathRows.length > 0) {
            await db.cpoCnoInspectionPhotos.bulkCreate(pathRows);
        }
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
        if (isPhotoQuestion(question)) continue;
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
        questionnaireSnapshot:APP_QUESTIONS.map((question) => ({
            ...question,
            options:[...(question.options || [])],
            visibleWhen:question.visibleWhen ? { ...question.visibleWhen } : null,
        })),
    });
    return inspection;
};

module.exports = {
    getAppAssignmentQuestionnaire,
    getAppInspection,
    isPhotoQuestion,
    requireOfficer,
    saveAppDraftAnswers,
    saveAppDraftMedia,
    submitAppInspection,
};