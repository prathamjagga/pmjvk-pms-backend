"use strict";

const {
    QUESTIONS,
} = require("../migrations/20261113120000-create-cpo-cno-field-visit-module");
const {
    MEDIA_QUESTIONS,
} = require("../migrations/20261117160000-add-question-attached-media-to-cpo-cno");
const { paginateQuestionSections } = require("./cpoCnoQuestionnairePagination");

// Reuse the migration seed data so the officer questionnaire cannot drift.
const FIXED_QUESTIONS = [...QUESTIONS, ...MEDIA_QUESTIONS]
    .map((question) => ({
        ...question,
        options: [...(question.options || [])],
        visibleWhen: question.visibleWhen ? { ...question.visibleWhen } : null,
        isActive: true,
    }))
    .sort(
        (left, right) =>
            left.sectionOrder - right.sectionOrder ||
            left.displayOrder - right.displayOrder
    );

const getFixedQuestionSet = ({ current = 1 } = {}) => {
    const groups = new Map();
    for (const question of FIXED_QUESTIONS) {
        if (!groups.has(question.section)) {
            groups.set(question.section, {
                section: question.section,
                sectionLabel: question.sectionLabel,
                sectionOrder: question.sectionOrder,
                questions: [],
            });
        }
        groups.get(question.section).questions.push(question);
    }

    const sections = [...groups.values()];
    const currentPage = Number(current);
    if (!Number.isInteger(currentPage) || currentPage < 1) {
        throw Object.assign(new Error("current must be a positive page number"), {
            statusCode: 400,
        });
    }
    if (currentPage > sections.length) {
        throw Object.assign(
            new Error("current is beyond the last questionnaire page"),
            { statusCode: 400 }
        );
    }

    const page = paginateQuestionSections(sections, currentPage);
    return {
        questions: page.questions,
        sectionName: page.sectionName,
        current: page.current,
        nextpage: page.nextpage,
        isnextlast: page.isnextlast,
        hasNextPage: page.hasNextPage,
        isLastPage: page.isLastPage,
        totalPages: page.totalPages,
    };
};

const getFixedQuestions = () =>
    FIXED_QUESTIONS.map((question) => ({
        ...question,
        options: [...question.options],
        visibleWhen: question.visibleWhen ? { ...question.visibleWhen } : null,
    }));

module.exports = { getFixedQuestionSet, getFixedQuestions };
