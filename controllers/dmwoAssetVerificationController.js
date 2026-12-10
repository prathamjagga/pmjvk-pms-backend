"use strict";

const service = require("../services/dmwoAssetVerificationService");
const {
  getQuestionByNumber,
  getQuestionById,
  getImmediateMediaQuestion,
  getRequiredMediaFields,
  isUploadReference,
} = require("../utils/dmwoAssetVerification");
const { errorResponse, successResponse } = require("../utils/cpoCnoResponse");

const respond = (res, operation, message) =>
  operation
    .then((data) => successResponse(res, data, message))
    .catch((error) => errorResponse(res, error));

// Same base as files/upload: protocol + host + /uploads + relative path.
const toUploadedFileUrl = (req, filePath) => {
  const relativePath = String(filePath || "").split("uploads")[1];
  if (!relativePath) return filePath;
  return `${req.protocol}://${req.get("host")}/uploads${relativePath}`;
};

const hasMediaUrlAnswer = (mediaQuestion, answer, additionalAnswers = []) => {
  if (!mediaQuestion) return false;
  if (isUploadReference(answer)) return true;
  const existing = additionalAnswers.find(
    ({ questionId }) => questionId === mediaQuestion.id
  );
  return isUploadReference(existing?.answer);
};

const getVerification = (req, res) =>
  respond(
    res,
    service.getAssetVerification(req.query.unitId),
    "DMWO asset verification fetched successfully"
  );

const getQuestions = async (req, res) => {
  try {
    const questions = await service.getAssetVerificationQuestions(
      req.query.unitId
    );
    return res.status(200).json({
      status: 200,
      statusMessage: "success",
      error: "",
      data: questions,
    });
  } catch (error) {
    return errorResponse(res, error);
  }
};

const parseAnswer = (value) => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    const error = new Error("answer must contain valid JSON");
    error.statusCode = 400;
    throw error;
  }
};

const parseAssessment = (body = {}, unitId) => {
  if (body.assessment === undefined) {
    const question =
      getQuestionByNumber(body.questionId) ||
      getQuestionById(String(body.questionId));
    if (!question) {
      const error = new Error("questionId is not valid");
      error.statusCode = 400;
      throw error;
    }
    return {
      question,
      answer: parseAnswer(body.answer),
      additionalAnswers: [],
    };
  }

  const assessment = parseAnswer(body.assessment);
  if (!Array.isArray(assessment) || assessment.length === 0) {
    const error = new Error(
      "assessment must contain at least one question"
    );
    error.statusCode = 400;
    throw error;
  }
  if (!String(unitId || body.assetId || "").trim()) {
    const error = new Error(
      "unitId is required with assessment"
    );
    error.statusCode = 400;
    throw error;
  }
  const parsedEntries = assessment.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      const error = new Error("assessment entries must be objects");
      error.statusCode = 400;
      throw error;
    }
    const question =
      getQuestionById(String(entry.questionId)) ||
      getQuestionByNumber(entry.questionId);
    if (!question) {
      const error = new Error("assessment questionId is not valid");
      error.statusCode = 400;
      throw error;
    }
    let answer = entry.answer;
    if (question.answerType === "YES_NO" && typeof answer === "boolean") {
      answer = answer ? "YES" : "NO";
    }
    return { question, answer };
  });

  const questionIds = parsedEntries.map(({ question }) => question.id);
  if (new Set(questionIds).size !== questionIds.length) {
    const error = new Error("assessment questionIds must be unique");
    error.statusCode = 400;
    throw error;
  }
  if (
    parsedEntries.length > 1 &&
    (parsedEntries[0].question.answerType !== "YES_NO" ||
      parsedEntries
        .slice(1)
        .some(({ question }) => question.parentId !== parsedEntries[0].question.id))
  ) {
    const error = new Error(
      "Additional assessment entries must be children of the first Yes/No question"
    );
    error.statusCode = 400;
    throw error;
  }

  return {
    ...parsedEntries[0],
    additionalAnswers: parsedEntries.slice(1).map(({ question, answer }) => ({
      questionId: question.id,
      answer,
    })),
  };
};

const saveAnswer = async (req, res) => {
  try {
    const unitId = req.query.unitId || req.body?.assetId;
    const { question, answer, additionalAnswers } = parseAssessment(
      req.body,
      unitId
    );
    const questionId = question.id;
    const filesByField = req.files || {};
    const uploadedFields = Object.keys(filesByField).filter(
      (field) => filesByField[field]?.length
    );
    const expectedFields = getRequiredMediaFields(questionId);
    const inlineMediaQuestion = getImmediateMediaQuestion(questionId, answer);
    const explicitMediaAnswer = additionalAnswers.find(({ questionId: id }) =>
      getRequiredMediaFields(id).length
    );
    const explicitMediaQuestion = explicitMediaAnswer
      ? getQuestionById(explicitMediaAnswer.questionId)
      : null;
    const uploadQuestion = expectedFields.length
      ? question
      : inlineMediaQuestion || explicitMediaQuestion;
    const unexpectedField = uploadedFields.find(
      (field) => field !== "file" || !uploadQuestion
    );
    if (unexpectedField) {
      const error = new Error(
        `${unexpectedField} file is not expected for this answer`
      );
      error.statusCode = 400;
      throw error;
    }
    // Media may come as multipart `file` or as an /uploads URL in the assessment.
    if (
      uploadQuestion &&
      uploadedFields.length === 0 &&
      !hasMediaUrlAnswer(uploadQuestion, answer, additionalAnswers)
    ) {
      const error = new Error(
        "A file upload or uploaded file URL is required for this question"
      );
      error.statusCode = 400;
      throw error;
    }

    let normalizedAnswer = answer;
    if (uploadedFields.length) {
      const file = filesByField.file[0];
      if (
        uploadQuestion.answerType === "IMAGE" &&
        !file.mimetype.startsWith("image/")
      ) {
        const error = new Error("This question requires an image file");
        error.statusCode = 400;
        throw error;
      }
      if (
        uploadQuestion.answerType === "AUDIO" &&
        !file.mimetype.startsWith("audio/")
      ) {
        const error = new Error("This question requires an audio file");
        error.statusCode = 400;
        throw error;
      }
      const fileUrl = toUploadedFileUrl(req, file.path);
      if (question.answerType === "YES_NO") {
        const mediaAnswer = {
          questionId: uploadQuestion.id,
          answer: fileUrl,
        };
        const existingMediaAnswer = additionalAnswers.find(
          ({ questionId: id }) => id === uploadQuestion.id
        );
        if (existingMediaAnswer) {
          existingMediaAnswer.answer = mediaAnswer.answer;
        } else {
          additionalAnswers.push(mediaAnswer);
        }
      } else {
        normalizedAnswer = fileUrl;
      }
    }

    const result = await service.saveAssetVerificationAnswer({
      unitId,
      assetId: req.body?.assetId,
      questionId,
      answer: normalizedAnswer,
      additionalAnswers,
    });
    return successResponse(
      res,
      result,
      "DMWO asset verification draft saved successfully"
    );
  } catch (error) {
    return errorResponse(res, error);
  }
};

const getPreview = (req, res) =>
  respond(
    res,
    service.getAssetVerificationPreview(req.query.unitId),
    "DMWO asset verification preview fetched successfully"
  );

const submitVerification = (req, res) =>
  respond(
    res,
    service.submitAssetVerification({
      unitId: req.query.unitId,
      userId: req.user?.userId || req.user?.id || req.user?.Id,
      declarationConfirmed: req.body?.declarationConfirmed,
    }),
    "DMWO asset verification submitted successfully"
  );

module.exports = {
  getPreview,
  getQuestions,
  getVerification,
  parseAssessment,
  saveAnswer,
  submitVerification,
};
