"use strict";

const PARENT_QUESTIONS = [
  {
    id: "handover",
    number: 1,
    text: "Has the asset been handed over to the User Department and the handover record confirmed?",
    answerType: "YES_NO",
    required: true,
    evidence: { yes: ["photo", "date"], no: ["remarks"] },
  },
  {
    id: "assetMatches",
    number: 2,
    text: "Have you verified that the asset exists and matches the approved PMJVK asset record?",
    answerType: "YES_NO",
    required: true,
    evidence: { yes: ["photo"], no: ["remarks"] },
  },
  {
    id: "functional",
    number: 3,
    text: "Is the asset functional and ready to deliver its intended service?",
    answerType: "YES_NO",
    required: true,
    evidence: { yes: ["photo"], no: ["remarks"] },
  },
  {
    id: "safeUsable",
    number: 4,
    text: "Are the building and service spaces safe and usable, with any visible civil-work defects addressed?",
    answerType: "YES_NO",
    required: true,
    evidence: { yes: ["photo"], no: ["remarks"] },
  },
  {
    id: "electricity",
    number: 5,
    text: "Is reliable electricity available for the asset’s intended operations?",
    answerType: "YES_NO",
    required: true,
    facilityCheck: true,
    evidence: { yes: ["photo"], no: ["remarks"] },
  },
  {
    id: "water",
    number: 6,
    text: "Is water available and usable wherever required for the service?",
    answerType: "YES_NO",
    required: true,
    facilityCheck: true,
    evidence: { yes: ["photo"], no: ["remarks"] },
  },
  {
    id: "sanitation",
    number: 7,
    text: "Are sanitation facilities available, clean and usable?",
    answerType: "YES_NO",
    required: true,
    facilityCheck: true,
    evidence: { yes: ["photo"], no: ["remarks"] },
  },
  {
    id: "furnitureEquipment",
    number: 8,
    text: "Have you ensured that the required furniture and equipment are available and usable for the intended service?",
    answerType: "YES_NO",
    required: true,
    facilityCheck: true,
    evidence: { yes: ["photo"], no: ["remarks"] },
  },
  {
    id: "accessibility",
    number: 9,
    text: "Is a usable ramp or other required PwD access provided?",
    answerType: "YES_NO",
    required: true,
    facilityCheck: true,
    evidence: { yes: ["photo"], no: ["remarks"] },
  },
  {
    id: "safety",
    number: 10,
    text: "Are the required safety arrangements in place and usable?",
    answerType: "YES_NO",
    required: true,
    facilityCheck: true,
    evidence: { yes: ["photo"], no: ["remarks"] },
  },
  {
    id: "signage",
    number: 11,
    text: "Is the prescribed PMJVK signage/display board installed and legible?",
    answerType: "YES_NO",
    required: true,
    facilityCheck: true,
    evidence: { yes: ["photo"], no: ["remarks"] },
  },
  {
    id: "inaugurated",
    number: 12,
    text: "Has the asset been inaugurated?",
    answerType: "YES_NO",
    required: true,
    facilityCheck: true,
    evidence: { yes: ["photo", "date"], no: ["remarks"] },
    optionalFields: { no: ["tentativeDate"] },
  },
  {
    id: "serviceUse",
    number: 13,
    text: "Is the asset being used for the intended public service?",
    answerType: "YES_NO",
    required: true,
    evidence: { yes: ["photo", "record"], no: ["remarks"] },
  },
  {
    id: "staffAvailable",
    number: 14,
    text: "Is the required staff available for the intended service to operate?",
    answerType: "YES_NO",
    required: true,
    evidence: { yes: ["evidence"], no: ["remarks"] },
  },
  {
    id: "maintenance",
    number: 15,
    text: "Are maintenance arrangements in place to keep the asset operational?",
    answerType: "YES_NO",
    required: true,
    evidence: { yes: ["evidence"], no: ["remarks"] },
  },
  {
    id: "assetPhotograph",
    number: 16,
    text: "Asset photograph",
    answerType: "IMAGE",
    required: true,
  },
  {
    id: "dmwoVoiceNote",
    number: 17,
    text: "DMWO voice note",
    answerType: "AUDIO",
    required: false,
  },
];

const MINIMUM_ELIGIBLE_UNIT_COST = 500;

const FACILITY_QUESTION_IDS = PARENT_QUESTIONS.filter((question) => question.facilityCheck)
  .map((question) => question.id);
const CHILD_FIELD_METADATA = {
  photo: { questionType: "IMAGE", text: "Image" },
  date: { questionType: "DATE", text: "Date" },
  record: { questionType: "FILE", text: "Supporting record" },
  evidence: { questionType: "FILE", text: "Supporting evidence" },
  remarks: { questionType: "TEXT", text: "No reason / remarks" },
  tentativeDate: { questionType: "DATE", text: "Tentative date" },
};

const getChildQuestions = (parent, branch, fields, inheritedConditions) =>
  fields.map((field) => {
    const metadata = CHILD_FIELD_METADATA[field];
    return {
      id: `${parent.id}_${branch.toLowerCase()}_${field}`,
      parentId: parent.id,
      field,
      text: `${parent.text} - ${metadata.text}`,
      answerType: metadata.questionType,
      required: field !== "tentativeDate",
      visibleWhen: [
        ...inheritedConditions,
        { key: parent.id, value: branch },
      ],
    };
  });

let displayOrder = 0;
const QUESTIONS = PARENT_QUESTIONS.flatMap((parent) => {
  const inheritedConditions = parent.facilityCheck
    ? [{ key: "functional", value: "YES" }]
    : [];
  const questions = [
    {
      ...parent,
      displayOrder: ++displayOrder,
      visibleWhen: inheritedConditions.length ? inheritedConditions : null,
    },
  ];

  if (parent.answerType === "YES_NO") {
    questions.push(
      ...getChildQuestions(
        parent,
        "YES",
        parent.evidence.yes,
        inheritedConditions
      ),
      ...getChildQuestions(
        parent,
        "NO",
        parent.evidence.no,
        inheritedConditions
      )
    );
    if (parent.optionalFields) {
      questions.push(
        ...getChildQuestions(
          parent,
          "NO",
          parent.optionalFields.no,
          inheritedConditions
        )
      );
    }
  }

  return questions.map((question) => ({
    ...question,
    displayOrder: question.displayOrder || ++displayOrder,
  }));
});

const isQuestionActive = (question, answers) =>
  !question.visibleWhen ||
  question.visibleWhen.every((condition) => answers[condition.key] === condition.value);

const getActiveQuestions = (answers = {}) =>
  QUESTIONS.filter((question) => isQuestionActive(question, answers));

const getNextQuestion = (answers = {}) =>
  getActiveQuestions(answers).find(
    (question) => question.required && !Object.hasOwn(answers, question.id)
  ) || null;

const getRequiredMediaFields = (questionId) => {
  const question = QUESTIONS.find((item) => item.id === questionId);
  return ["IMAGE", "FILE", "AUDIO"].includes(question?.answerType) ? ["file"] : [];
};

const getQuestionByNumber = (questionId) => {
  const number = Number(questionId);
  if (!Number.isInteger(number)) return null;
  return PARENT_QUESTIONS.find((question) => question.number === number) || null;
};

const getQuestionById = (questionId) =>
  QUESTIONS.find((question) => question.id === questionId) || null;

const getImmediateMediaQuestion = (questionId, answer) => {
  const question = getQuestionById(questionId);
  const branch = answer === true || answer === "YES" ? "YES" : null;
  if (question?.answerType !== "YES_NO" || !branch) return null;
  return (
    QUESTIONS.find(
      (item) =>
        item.parentId === question.id &&
        item.visibleWhen?.some(
          (condition) =>
            condition.key === question.id && condition.value === branch
        ) &&
        ["IMAGE", "FILE", "AUDIO"].includes(item.answerType)
    ) || null
  );
};

const toQuestionApiItem = (question, answer = null) => ({
  id: question.id,
  questionId: question.id,
  questionText: question.text,
  questionType: question.answerType,
  isMandatory: question.required,
  answer,
  displayOrder: question.displayOrder,
  maxLength: question.answerType === "TEXT" ? 2000 : null,
  visibleWhen: question.visibleWhen,
  dateFormat: question.answerType === "DATE" ? "yyyy-MM-dd" : null,
  options:
    question.answerType === "YES_NO"
      ? [
          { optionId: 1, optionValue: "YES", displayOrder: 1 },
          { optionId: 2, optionValue: "NO", displayOrder: 2 },
        ]
      : [],
});

const toQuestionApiResponse = (answers = {}) =>
  QUESTIONS.map((question) =>
    toQuestionApiItem(question, answers[question.id] ?? null)
  );

const normalizeStoredAnswers = (storedAnswers = {}) => {
  const answers = { ...storedAnswers };
  for (const question of PARENT_QUESTIONS) {
    const oldAnswer = storedAnswers[question.id];
    if (question.answerType !== "YES_NO" || !oldAnswer || typeof oldAnswer !== "object") {
      continue;
    }
    const response =
      typeof oldAnswer.response === "string"
        ? oldAnswer.response.toUpperCase()
        : null;
    if (response !== "YES" && response !== "NO") continue;
    answers[question.id] = response;
    const fields = question.evidence[response.toLowerCase()];
    for (const field of fields) {
      const childId = `${question.id}_${response.toLowerCase()}_${field}`;
      if (oldAnswer[field] !== undefined) answers[childId] = oldAnswer[field];
    }
    for (const field of question.optionalFields?.[response.toLowerCase()] || []) {
      const childId = `${question.id}_${response.toLowerCase()}_${field}`;
      if (oldAnswer[field] !== undefined) answers[childId] = oldAnswer[field];
    }
  }
  for (const question of PARENT_QUESTIONS) {
    if (
      ["IMAGE", "PHOTO", "AUDIO"].includes(question.answerType) &&
      answers[question.id] &&
      typeof answers[question.id] === "object"
    ) {
      answers[question.id] = answers[question.id].filePath;
    }
  }
  return answers;
};

const clearDescendantAnswers = (answers, parentId) => {
  for (const question of QUESTIONS) {
    if (!question.visibleWhen?.some((condition) => condition.key === parentId)) {
      continue;
    }
    delete answers[question.id];
    clearDescendantAnswers(answers, question.id);
  }
};

const isEligibleUnitCost = (unitCost) => {
  const cost = Number(unitCost);
  return Number.isFinite(cost) && cost >= MINIMUM_ELIGIBLE_UNIT_COST;
};

const isValidDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const isUploadReference = (value) => {
  if (typeof value !== "string" || !value.trim()) return false;
  let pathname;
  try {
    pathname = value.startsWith("/")
      ? new URL(value, "http://localhost").pathname
      : new URL(value).pathname;
  } catch {
    return false;
  }
  return (
    pathname.startsWith("/uploads/") &&
    !pathname.split("/").some((segment) => segment === "." || segment === "..")
  );
};

const validateAnswer = (questionId, answer) => {
  const question = getQuestionById(questionId);
  if (!question) return { error: "questionId is not valid" };
  if (question.answerType === "YES_NO") {
    if (answer === true || answer === "YES") return { value: "YES" };
    if (answer === false || answer === "NO") return { value: "NO" };
    return { error: `${questionId} answer must be YES or NO` };
  }
  if (answer === undefined || answer === null) {
    return question.required
      ? { error: `${questionId} answer is required` }
      : { value: null };
  }
  if (question.answerType === "DATE") {
    return isValidDate(answer)
      ? { value: answer }
      : { error: `${questionId} answer must be a date in yyyy-MM-dd format` };
  }
  if (question.answerType === "TEXT") {
    if (typeof answer !== "string" || !answer.trim()) {
      return { error: `${questionId} answer is required` };
    }
    if (answer.length > 2000) {
      return { error: `${questionId} answer must be at most 2000 characters` };
    }
    return { value: answer.trim() };
  }
  if (["IMAGE", "FILE", "AUDIO"].includes(question.answerType)) {
    return isUploadReference(answer)
      ? { value: answer.trim() }
      : { error: `${questionId} answer must be an uploaded file URL` };
  }
  return { error: `${questionId} has an unsupported question type` };
};

const buildPreview = (answers = {}) =>
  getActiveQuestions(answers).map((question) =>
    toQuestionApiItem(question, answers[question.id] ?? null)
  );

module.exports = {
  FACILITY_QUESTION_IDS,
  MINIMUM_ELIGIBLE_UNIT_COST,
  QUESTIONS,
  PARENT_QUESTIONS,
  buildPreview,
  clearDescendantAnswers,
  getActiveQuestions,
  getNextQuestion,
  getQuestionByNumber,
  getQuestionById,
  getImmediateMediaQuestion,
  getRequiredMediaFields,
  isEligibleUnitCost,
  isQuestionActive,
  isUploadReference,
  normalizeStoredAnswers,
  toQuestionApiResponse,
  validateAnswer,
};
