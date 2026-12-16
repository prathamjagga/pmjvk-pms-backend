"use strict";

const INPUT_TYPES = new Set([
    "TEXT",
    "TEXTAREA",
    "NUMBER",
    "DATE",
    "YES_NO",
    "CHECKBOX",
    "SELECT",
    "RADIO",
    "MULTI_SELECT",
    "PHOTO",
    "VIDEO",
]);

const QUESTION_FIELDS = [
    "section",
    "sectionLabel",
    "questionText",
    "inputType",
    "options",
    "isRequired",
    "visibleWhen",
    "sectionOrder",
    "displayOrder",
    "isActive",
];

const createValidationError = (message) =>
    Object.assign(new Error(message), { statusCode: 400 });

const normalizeQuestionPayload = (payload, { create = false } = {}) => {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw createValidationError("Question data must be an object");
    }

    if (create && !/^[a-z][a-z0-9_]{0,99}$/.test(payload.questionKey || "")) {
        throw createValidationError(
            "questionKey must start with a lowercase letter and contain only lowercase letters, numbers, and underscores"
        );
    }
    if (!create && Object.hasOwn(payload, "questionKey")) {
        throw createValidationError("questionKey cannot be changed");
    }

    const result = {};
    for (const field of QUESTION_FIELDS) {
        if (Object.hasOwn(payload, field)) {
            result[field] = payload[field];
        }
    }

    if (create || Object.hasOwn(result, "section")) {
        result.section = String(result.section || "").trim();
        if (!result.section || result.section.length > 50) {
            throw createValidationError("section is required and must be at most 50 characters");
        }
    }
    if (create || Object.hasOwn(result, "sectionLabel")) {
        result.sectionLabel = String(result.sectionLabel || "").trim();
        if (!result.sectionLabel || result.sectionLabel.length > 100) {
            throw createValidationError(
                "sectionLabel is required and must be at most 100 characters"
            );
        }
    }
    if (create || Object.hasOwn(result, "questionText")) {
        result.questionText = String(result.questionText || "").trim();
        if (!result.questionText) {
            throw createValidationError("questionText is required");
        }
    }
    if (create || Object.hasOwn(result, "inputType")) {
        result.inputType = String(result.inputType || "").trim().toUpperCase();
        if (!INPUT_TYPES.has(result.inputType)) {
            throw createValidationError(
                `inputType must be one of ${[...INPUT_TYPES].join(", ")}`
            );
        }
    }
    if (Object.hasOwn(result, "options")) {
        if (!Array.isArray(result.options)) {
            throw createValidationError("options must be an array of strings");
        }
        result.options = [
            ...new Set(
                result.options.map((option) => String(option || "").trim())
            ),
        ];
        if (result.options.some((option) => !option)) {
            throw createValidationError("options cannot contain empty values");
        }
    }
    if (create && !Object.hasOwn(result, "options")) {
        result.options = [];
    }
    if (Object.hasOwn(result, "isRequired")) {
        if (typeof result.isRequired !== "boolean") {
            throw createValidationError("isRequired must be a boolean");
        }
    } else if (create) {
        result.isRequired = false;
    }
    if (Object.hasOwn(result, "visibleWhen")) {
        const condition = result.visibleWhen;
        if (condition !== null) {
            if (
                !condition ||
                typeof condition !== "object" ||
                Array.isArray(condition) ||
                typeof condition.questionKey !== "string" ||
                !condition.questionKey.trim() ||
                !Object.hasOwn(condition, "equals") ||
                !["string", "number", "boolean"].includes(
                    typeof condition.equals
                )
            ) {
                throw createValidationError(
                    "visibleWhen must be null or contain questionKey and equals"
                );
            }
            result.visibleWhen = {
                questionKey: condition.questionKey.trim(),
                equals: condition.equals,
            };
        }
    } else if (create) {
        result.visibleWhen = null;
    }
    for (const field of ["sectionOrder", "displayOrder"]) {
        if (Object.hasOwn(result, field)) {
            if (!Number.isInteger(result[field]) || result[field] < 1) {
                throw createValidationError(`${field} must be a positive integer`);
            }
        } else if (create) {
            result[field] = 1;
        }
    }
    if (Object.hasOwn(result, "isActive")) {
        if (typeof result.isActive !== "boolean") {
            throw createValidationError("isActive must be a boolean");
        }
    } else if (create) {
        result.isActive = true;
    }

    const inputType = result.inputType;
    const options = result.options;
    if (
        (inputType === "SELECT" ||
            inputType === "RADIO" ||
            inputType === "MULTI_SELECT") &&
        (!Array.isArray(options) || options.length === 0)
    ) {
        throw createValidationError(
            `${inputType} questions require at least one option`
        );
    }
    if (
        inputType &&
        !["SELECT", "RADIO", "MULTI_SELECT"].includes(inputType) &&
        Array.isArray(options) &&
        options.length > 0
    ) {
        throw createValidationError(
            "options are only allowed for SELECT, RADIO, and MULTI_SELECT questions"
        );
    }

    if (create) {
        result.questionKey = payload.questionKey;
    }
    if (Object.keys(result).length === 0) {
        throw createValidationError("At least one question field is required");
    }
    return result;
};

const isEmptyAnswer = (value) =>
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0);

const shouldRequireGeoTaggedPhotos = (answers = {}) =>
    String(answers.geotagged_photos_taken || "")
        .trim()
        .toUpperCase() === "YES";

const isQuestionVisible = (question, answers) => {
    const condition = question.visibleWhen;
    if (!condition) {
        return true;
    }

    const answer = answers[condition.questionKey];
    if (Array.isArray(answer)) {
        return answer.map(String).includes(String(condition.equals));
    }
    return String(answer ?? "").toUpperCase() ===
        String(condition.equals).toUpperCase();
};

const validateAnswer = (question, value, { enforceRequired = false } = {}) => {
    if (
        isEmptyAnswer(value) ||
        (enforceRequired &&
            question.isRequired &&
            typeof value === "string" &&
            value.trim() === "")
    ) {
        return enforceRequired && question.isRequired
            ? "This answer is required"
            : null;
    }

    switch (question.inputType) {
        case "TEXT":
        case "TEXTAREA": {
            if (typeof value !== "string" || value.length > 10000) {
                return "Answer must be text no longer than 10000 characters";
            }
            if (
                question.questionKey === "inspection_captured_at" &&
                (Number.isNaN(Date.parse(value)) ||
                    !/[T ]\d{2}:\d{2}/.test(value))
            ) {
                return "Answer must include a valid date and time";
            }
            if (
                [
                    "inspecting_officer_contact",
                    "accompanying_officer_contact",
                ].includes(question.questionKey) &&
                !/^(?:\+?91)?[6-9]\d{9}$/.test(value.replace(/[\s()-]/g, ""))
            ) {
                return "Answer must be a valid Indian mobile number";
            }
            return null;
        }
        case "NUMBER": {
            if (
                (typeof value !== "number" && typeof value !== "string") ||
                (typeof value === "string" && !value.trim())
            ) {
                return "Answer must be a valid number";
            }
            const number = Number(value);
            const isLatitude = question.questionKey === "inspection_latitude";
            const isLongitude = question.questionKey === "inspection_longitude";
            if (!Number.isFinite(number) || (!isLatitude && !isLongitude && number < 0)) {
                return "Answer must be a non-negative number";
            }
            if (
                (isLatitude && (number < -90 || number > 90)) ||
                (isLongitude && (number < -180 || number > 180))
            ) {
                return "Answer is outside the valid coordinate range";
            }
            if (
                [
                    "operational_days_per_week",
                    "register_based_footfall_count",
                    "community_feedback_video_count",
                ].includes(question.questionKey) &&
                !Number.isInteger(number)
            ) {
                return "Answer must be a whole number";
            }
            if (
                question.questionKey === "operational_days_per_week" &&
                number > 7
            ) {
                return "Operational days per week cannot exceed 7";
            }
            if (
                question.questionKey === "physical_progress_percentage" &&
                number > 100
            ) {
                return "Physical progress cannot exceed 100 percent";
            }
            return null;
        }
        case "DATE":
            return typeof value === "string" &&
                /^\d{4}-\d{2}-\d{2}$/.test(value) &&
                !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
                new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
                ? null
                : "Answer must be a valid date in YYYY-MM-DD format";
        case "YES_NO":
            return ["YES", "NO"].includes(String(value).toUpperCase())
                ? null
                : "Answer must be YES or NO";
        case "CHECKBOX":
            if (typeof value !== "boolean") {
                return "Answer must be a boolean";
            }
            if (enforceRequired && question.isRequired && !value) {
                return "This confirmation must be checked";
            }
            return null;
        case "SELECT":
        case "RADIO":
            return question.options.includes(value)
                ? null
                : "Answer must be one of the configured options";
        case "MULTI_SELECT":
            return Array.isArray(value) &&
                value.every((item) => question.options.includes(item))
                ? null
                : "Answer must be an array containing only configured options";
        default:
            return "Unsupported question input type";
    }
};

module.exports = {
    INPUT_TYPES: [...INPUT_TYPES],
    QUESTION_FIELDS,
    isEmptyAnswer,
    isQuestionVisible,
    normalizeQuestionPayload,
    shouldRequireGeoTaggedPhotos,
    validateAnswer,
};
