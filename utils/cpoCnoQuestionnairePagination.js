"use strict";

const DISABLED_QUESTION_KEYS = new Set([
    "asset_id",
    "asset_name_type",
    "state_ut_district_block_town",
    "sanctioned_cost",
    "total_funds_released_to_agency",
    "quality_basic_utilities_photo",
    "display_board_photo",
    "photo_front_board",
    "photo_interior",
    "photo_utility_block",
    "photo_interaction",
    "reported_expenditure",
    "unspent_balance",
    "financial_data_as_of",
    "sanctioned_start_date",
    "stipulated_completion_date",
    "inspecting_officer_type",
    "inspecting_officer_name",
    "inspecting_officer_designation",
]);

const getSectionName = (sectionLabel) =>
    String(sectionLabel || "")
        .replace(/^[A-Z]\.\s*/i, "")
        .replace(/^Questionnaire\s*-\s*/i, "")
        .trim();

const paginateQuestionSections = (sections, current) => {
    const totalPages = sections.length;
    const nextpage = current < totalPages ? current + 1 : null;
    const section = sections[current - 1] || null;
    const questions = (section?.questions || []).map(
        ({
            section: _section,
            sectionLabel: _sectionLabel,
            sectionOrder: _sectionOrder,
            ...question
        }) => ({
            ...question,
            disabled: DISABLED_QUESTION_KEYS.has(question.questionKey),
        })
    );

    return {
        sectionName: getSectionName(section?.sectionLabel),
        questions,
        current,
        nextpage,
        isnextlast: nextpage !== null && nextpage === totalPages,
        hasNextPage: nextpage !== null,
        isLastPage: nextpage === null,
        totalPages,
    };
};

const attachQuestionAnswers = (questions, answers = {}, media = []) => {
    const mediaByQuestion = new Map();
    for (const item of media) {
        const row = typeof item.toJSON === "function" ? item.toJSON() : item;
        if (!row.questionKey) continue;
        const questionMedia = mediaByQuestion.get(row.questionKey) || [];
        questionMedia.push({
            Id: row.Id,
            filePath: row.filePath,
            originalName: row.originalName,
            mimeType: row.mimeType,
            mediaType: row.mediaType,
            latitude: row.latitude,
            longitude: row.longitude,
            capturedAt: row.capturedAt,
        });
        mediaByQuestion.set(row.questionKey, questionMedia);
    }

    return questions.map((question) => {
        const { referencePhotos, ...questionResponse } = question;
        const answer =
            ["PHOTO", "VIDEO", "PDF"].includes(question.inputType)
                ? mediaByQuestion.get(question.questionKey) ||
                    referencePhotos ||
                    null
                : answers?.[question.questionKey] ?? null;
        return { ...questionResponse, answer };
    });
};

module.exports = {
    DISABLED_QUESTION_KEYS,
    attachQuestionAnswers,
    paginateQuestionSections,
};
