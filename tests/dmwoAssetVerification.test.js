"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildPreview,
  clearDescendantAnswers,
  getActiveQuestions,
  getImmediateMediaQuestion,
  getNextQuestion,
  getQuestionById,
  getRequiredMediaFields,
  isEligibleUnitCost,
  QUESTIONS,
  toQuestionApiResponse,
  validateAnswer,
} = require("../utils/dmwoAssetVerification");

const uploadUrl = "https://pms.example.gov/uploads/dmwo/handover.jpg";

test("parent questions stay active regardless of functional answer", () => {
  const withFunctionalNo = getActiveQuestions({ functional: "NO" });
  const withElectricityYes = getActiveQuestions({
    functional: "NO",
    electricity: "YES",
  });

  assert.equal(withFunctionalNo.some((question) => question.id === "electricity"), true);
  assert.equal(
    withFunctionalNo.some((question) => question.id === "electricity_yes_photo"),
    false
  );
  assert.equal(
    withElectricityYes.some((question) => question.id === "electricity_yes_photo"),
    true
  );
  assert.equal(getNextQuestion({}).id, "handover");
  assert.equal(
    buildPreview({ handover: "NO" }).some(
      (question) => question.id === "handover_no_remarks"
    ),
    true
  );
  assert.equal(
    buildPreview({ handover: "YES" }).some(
      (question) => question.id === "handover_no_remarks"
    ),
    false
  );
});

test("parent and conditional child answers validate separately", () => {
  assert.equal(validateAnswer("functional", true).value, "YES");
  assert.equal(validateAnswer("functional", false).value, "NO");
  assert.equal(getQuestionById("functional_yes_photo").answerType, "IMAGE");
  assert.equal(validateAnswer("functional_yes_photo", uploadUrl).value, uploadUrl);
  assert.equal(
    validateAnswer("handover_no_remarks", "Handover is pending").value,
    "Handover is pending"
  );
  assert.equal(
    validateAnswer("handover_yes_date", "2026-02-30").error,
    "handover_yes_date answer must be a date in yyyy-MM-dd format"
  );
});

test("media fields belong to the separate child questions", () => {
  assert.deepEqual(getRequiredMediaFields("serviceUse_yes_photo"), ["file"]);
  assert.deepEqual(getRequiredMediaFields("serviceUse_yes_record"), ["file"]);
  assert.deepEqual(getRequiredMediaFields("serviceUse"), []);
  assert.equal(
    validateAnswer(
      "assetPhotograph",
      "https://other.example.gov/private/photo.jpg"
    ).error,
    "assetPhotograph answer must be an uploaded file URL"
  );
  assert.equal(validateAnswer("assetPhotograph", uploadUrl).value, uploadUrl);
});

test("conditional child questions use named parent IDs", () => {
  const photoQuestion = getQuestionById("functional_yes_photo");
  assert.deepEqual(photoQuestion.visibleWhen, [
    { key: "functional", value: "YES" },
  ]);
  assert.equal(QUESTIONS.some((question) => question.id === "handover"), true);
  assert.equal(
    QUESTIONS.some((question) => question.id === "handover_no_remarks"),
    true
  );
  assert.equal(getImmediateMediaQuestion("handover", "YES").id, "handover_yes_photo");
  assert.equal(getImmediateMediaQuestion("handover", "NO"), null);
});

test("changing a parent answer clears saved answers from its hidden branches", () => {
  const answers = {
    electricity: "YES",
    electricity_yes_photo: uploadUrl,
    electricity_no_remarks: "should be cleared with yes branch photo only via parent",
    water: "NO",
    water_no_remarks: "Connection unavailable",
  };
  clearDescendantAnswers(answers, "electricity");
  assert.deepEqual(answers, {
    electricity: "YES",
    water: "NO",
    water_no_remarks: "Connection unavailable",
  });
});

test("the asset verification questionnaire requires a unit cost of 5 crore", () => {
  assert.equal(isEligibleUnitCost(499.99), false);
  assert.equal(isEligibleUnitCost(500), true);
  assert.equal(isEligibleUnitCost("500.00"), true);
  assert.equal(isEligibleUnitCost(null), false);
});

test("question API output uses named IDs and omits applicableRole", () => {
  const questions = toQuestionApiResponse({ functional: "YES" });

  assert.equal(questions[0].questionId, "handover");
  assert.equal(
    questions.find((question) => question.questionId === "functional").answer,
    "YES"
  );
  assert.deepEqual(
    questions.find(
      (question) => question.questionId === "functional_yes_photo"
    ).visibleWhen,
    [{ key: "functional", value: "YES" }]
  );
  assert.equal(
    questions.some((question) => Object.hasOwn(question, "applicableRole")),
    false
  );
});
