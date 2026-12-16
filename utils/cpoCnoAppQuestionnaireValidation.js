"use strict";

const isVisible = (question, answers) => {
    if (!question.visibleWhen) return true;
    const expected = String(question.visibleWhen.equals).toUpperCase();
    const actual = String(answers[question.visibleWhen.questionKey] ?? "").toUpperCase();
    return actual === expected;
};

const isValidDate = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    );
};

const validateAppAnswer = (question, answer) => {
    if (answer === undefined || answer === null || answer === "") return "This answer is required";
    if (question.inputType === "YES_NO" && !["YES","NO"].includes(String(answer).toUpperCase())) return "Answer must be YES or NO";
    if ((question.inputType === "SELECT" || question.inputType === "RADIO") && !(question.options || []).includes(String(answer))) return "Select a valid option";
    if (
        question.inputType === "MULTI_SELECT" &&
        (!Array.isArray(answer) ||
            answer.length === 0 ||
            answer.some((value) => !(question.options || []).includes(value)))
    ) {
        return "Select one or more valid options";
    }
    if (question.inputType === "NUMBER" && (String(answer).trim() === "" || Number.isNaN(Number(answer)))) return "A valid number is required";
    if (question.inputType === "DATE" && !isValidDate(answer)) return "A valid date is required";
    return null;
};

module.exports = { isVisible, validateAppAnswer };