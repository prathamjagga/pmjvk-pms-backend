"use strict";

const isVisible = (question, answers) => {
    if (!question.visibleWhen) return true;
    const expected = String(question.visibleWhen.equals).toUpperCase();
    const actual = String(answers[question.visibleWhen.questionKey] ?? "").toUpperCase();
    return actual === expected;
};

const validateAppAnswer = (question, answer) => {
    if (answer === undefined || answer === null || answer === "") return "This answer is required";
    if (question.inputType === "YES_NO" && !["YES","NO"].includes(String(answer).toUpperCase())) return "Answer must be YES or NO";
    if (question.inputType === "SELECT" && !(question.options || []).includes(String(answer))) return "Select a valid option";
    if (question.inputType === "NUMBER" && (String(answer).trim() === "" || Number.isNaN(Number(answer)))) return "A valid number is required";
    if (question.inputType === "DATE" && !/^\d{4}-\d{2}-\d{2}$/.test(String(answer))) return "A valid date is required";
    return null;
};

module.exports = { isVisible, validateAppAnswer };