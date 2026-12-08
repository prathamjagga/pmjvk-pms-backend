"use strict";

const { Op } = require("sequelize");
const db = require("../models");
const {
  buildPreview,
  clearDescendantAnswers,
  getActiveQuestions,
  getNextQuestion,
  getQuestionByNumber,
  getQuestionById,
  isEligibleUnitCost,
  normalizeStoredAnswers,
  toQuestionApiResponse,
  validateAnswer,
} = require("../utils/dmwoAssetVerification");

const activeUnitWhere = {
  [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
};

const httpError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const requireUnitId = (unitId) => {
  const id = String(unitId || "").trim();
  if (!id) throw httpError("unitId is required", 400);
  return id;
};

const assertEligibleUnit = async (unitId, transaction) => {
  const unit = await db.projectUnitDetails.findOne({
    where: { ...activeUnitWhere, Id: unitId },
    attributes: ["Id", "unitCost"],
    transaction,
  });
  if (!unit) throw httpError("Unit not found", 404);
  if (!isEligibleUnitCost(unit.unitCost)) {
    throw httpError(
      "DMWO asset verification is available only for units costing 5 crore or above",
      403
    );
  }
  return unit;
};

const assertAssetVerificationEligible = async (unitId) => {
  const id = requireUnitId(unitId);
  return assertEligibleUnit(id);
};

const assertRequestUnitIdentifiers = (unit, { assetId } = {}) => {
  if (assetId !== undefined && String(assetId) !== String(unit.Id)) {
    throw httpError("assetId does not match unitId", 400);
  }
};

const serializeVerification = (unitId, record = null) => {
  const answers = normalizeStoredAnswers(record?.answers || {});
  const nextQuestionDefinition = getNextQuestion(answers);
  const nextQuestion = nextQuestionDefinition
    ? toQuestionApiResponse(answers).find(
        (question) => question.id === nextQuestionDefinition.id
      )
    : null;
  return {
    unitId,
    status: record?.status || "DRAFT",
    questions: buildPreview(answers),
    nextQuestion,
    previewReady: nextQuestion === null,
    declarationConfirmed: record?.declarationConfirmed || false,
    submittedAt: record?.submittedAt || null,
    submittedBy: record?.submittedBy || null,
    createdAt: record?.createdAt || null,
    updatedAt: record?.updatedAt || null,
  };
};

const getAssetVerification = async (unitId) => {
  const id = requireUnitId(unitId);
  await assertEligibleUnit(id);
  const record = await db.dmwoAssetVerifications.findOne({
    where: { unitId: id },
  });
  return serializeVerification(id, record);
};

const getAssetVerificationQuestions = async (unitId) => {
  const id = requireUnitId(unitId);
  await assertEligibleUnit(id);
  const record = await db.dmwoAssetVerifications.findOne({
    where: { unitId: id },
    attributes: ["answers"],
  });
  return toQuestionApiResponse(
    normalizeStoredAnswers(record?.answers || {})
  );
};

const saveAssetVerificationAnswer = async ({
  unitId,
  assetId,
  questionId,
  answer,
  additionalAnswers = [],
} = {}) => {
  const id = requireUnitId(unitId);
  if (
    (typeof questionId !== "string" && typeof questionId !== "number") ||
    !String(questionId).trim()
  ) {
    throw httpError("questionId is required", 400);
  }
  const question =
    getQuestionById(String(questionId).trim()) ||
    getQuestionByNumber(questionId);
  if (!question) throw httpError("questionId is not valid", 400);
  const normalizedQuestionId = question.id;

  const validated = validateAnswer(normalizedQuestionId, answer);
  if (validated.error) throw httpError(validated.error, 400);
  const answersToSave = [
    { question, questionId: normalizedQuestionId, value: validated.value },
  ];

  if (!Array.isArray(additionalAnswers)) {
    throw httpError("additionalAnswers must be an array", 400);
  }
  const childAnswers = additionalAnswers.map((additionalAnswer) => {
    const childQuestion = getQuestionById(additionalAnswer?.questionId);
    if (childQuestion?.parentId !== normalizedQuestionId) {
      throw httpError(
        "Additional answers must belong to the selected parent question",
        400
      );
    }
    const validatedChildAnswer = validateAnswer(
      childQuestion.id,
      additionalAnswer.answer
    );
    if (validatedChildAnswer.error) {
      throw httpError(validatedChildAnswer.error, 400);
    }
    return {
      question: childQuestion,
      questionId: childQuestion.id,
      value: validatedChildAnswer.value,
    };
  });
  childAnswers.sort((first, second) => first.question.displayOrder - second.question.displayOrder);
  answersToSave.push(...childAnswers);

  const result = await db.sequelize.transaction(async (transaction) => {
    const unit = await assertEligibleUnit(id, transaction);
    assertRequestUnitIdentifiers(unit, { assetId });
    const [record] = await db.dmwoAssetVerifications.findOrCreate({
      where: { unitId: id },
      defaults: { unitId: id },
      transaction,
    });
    await record.reload({
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (record.status === "SUBMITTED") {
      throw httpError("Submitted asset verification cannot be edited", 409);
    }

    const answers = normalizeStoredAnswers(record.answers || {});
    for (const item of answersToSave) {
      const isActive = getActiveQuestions(answers).some(
        (activeQuestion) => activeQuestion.id === item.questionId
      );
      if (!isActive) {
        throw httpError(
          "This question is not applicable for the current answers",
          400
        );
      }

      const nextQuestion = getNextQuestion(answers);
      const isPreviouslyAnswered = Object.hasOwn(answers, item.questionId);
      if (
        item.question.required &&
        !isPreviouslyAnswered &&
        nextQuestion?.id !== item.questionId
      ) {
        throw httpError(
          `Save ${nextQuestion?.id || "all required questions"} before this question`,
          400
        );
      }

      const previousAnswer = answers[item.questionId];
      answers[item.questionId] = item.value;
      if (
        item.question.answerType === "YES_NO" &&
        previousAnswer !== undefined &&
        previousAnswer !== item.value
      ) {
        clearDescendantAnswers(answers, item.questionId);
      }
    }

    await record.update({ answers }, { transaction });
    return record;
  });

  return serializeVerification(id, result);
};

const getAssetVerificationPreview = async (unitId) => {
  const id = requireUnitId(unitId);
  await assertEligibleUnit(id);
  const record = await db.dmwoAssetVerifications.findOne({
    where: { unitId: id },
  });
  const preview = serializeVerification(id, record);
  return {
    ...preview,
    declaration: {
      text: "I have verified the site findings and recorded the action taken or required on all deficiencies.",
      confirmed: preview.declarationConfirmed,
    },
  };
};

const submitAssetVerification = async ({
  unitId,
  userId,
  declarationConfirmed,
} = {}) => {
  const id = requireUnitId(unitId);
  if (declarationConfirmed !== true) {
    throw httpError("declarationConfirmed must be true to submit", 400);
  }
  if (!userId) throw httpError("Authenticated user is required", 401);

  const record = await db.sequelize.transaction(async (transaction) => {
    await assertEligibleUnit(id, transaction);
    const response = await db.dmwoAssetVerifications.findOne({
      where: { unitId: id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!response) {
      throw httpError("Save the questionnaire answers before submitting", 400);
    }
    if (response.status === "SUBMITTED") {
      throw httpError("Asset verification has already been submitted", 409);
    }

    const answers = normalizeStoredAnswers(response.answers || {});
    const nextQuestion = getNextQuestion(answers);
    if (nextQuestion) {
      throw httpError(
        `Complete required question ${nextQuestion.number} (${nextQuestion.id}) before submitting`,
        400
      );
    }

    await response.update(
      {
        declarationConfirmed: true,
        status: "SUBMITTED",
        submittedAt: new Date(),
        submittedBy: String(userId),
      },
      { transaction }
    );
    return response;
  });

  return serializeVerification(id, record);
};

module.exports = {
  assertAssetVerificationEligible,
  getAssetVerification,
  getAssetVerificationQuestions,
  getAssetVerificationPreview,
  saveAssetVerificationAnswer,
  submitAssetVerification,
};
