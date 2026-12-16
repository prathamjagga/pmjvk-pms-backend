"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    attachQuestionAnswers,
    paginateQuestionSections,
} = require("../utils/cpoCnoQuestionnairePagination");

test("questionnaire pagination keeps each section together and marks the last next page", () => {
    const sections = [
        {
            section: "A",
            sectionLabel: "A. Asset Details",
            questions: [
                { questionKey: "asset_id", section: "A", sectionLabel: "A. Asset Details", sectionOrder: 1 },
                { questionKey: "asset_name_type", section: "A", sectionLabel: "A. Asset Details", sectionOrder: 1 },
                { questionKey: "state_ut_district_block_town", section: "A", sectionLabel: "A. Asset Details", sectionOrder: 1 },
                { questionKey: "visit_date", section: "A", sectionLabel: "A. Asset Details", sectionOrder: 1 },
            ],
        },
        {
            section: "B",
            sectionLabel: "B. Questionnaire - Progress",
            questions: [{ questionKey: "b1", section: "B", sectionLabel: "B. Questionnaire - Progress", sectionOrder: 2 }],
        },
        {
            section: "C",
            sectionLabel: "C. Remarks",
            questions: [
                { questionKey: "c1", section: "C", sectionLabel: "C. Remarks", sectionOrder: 3 },
                { questionKey: "c2", section: "C", sectionLabel: "C. Remarks", sectionOrder: 3 },
            ],
        },
    ];

    const firstPage = paginateQuestionSections(sections, 1);
    assert.equal(firstPage.sectionName, "Asset Details");
    assert.deepEqual(firstPage.questions, [
        { questionKey: "asset_id", disabled: true },
        { questionKey: "asset_name_type", disabled: true },
        { questionKey: "state_ut_district_block_town", disabled: true },
        { questionKey: "visit_date", disabled: false },
    ]);
    assert.equal(firstPage.current, 1);
    assert.equal(firstPage.nextpage, 2);
    assert.equal(firstPage.isnextlast, false);
    assert.equal(firstPage.hasNextPage, true);
    assert.equal(firstPage.isLastPage, false);

    const secondPage = paginateQuestionSections(sections, 2);
    assert.equal(secondPage.sectionName, "Progress");
    assert.deepEqual(secondPage.questions, [{ questionKey: "b1", disabled: false }]);
    assert.equal(secondPage.nextpage, 3);
    assert.equal(secondPage.isnextlast, true);
    assert.equal(secondPage.hasNextPage, true);
    assert.equal(secondPage.isLastPage, false);

    const lastPage = paginateQuestionSections(sections, 3);
    assert.equal(lastPage.sectionName, "Remarks");
    assert.deepEqual(lastPage.questions, [
        { questionKey: "c1", disabled: false },
        { questionKey: "c2", disabled: false },
    ]);
    assert.equal(lastPage.nextpage, null);
    assert.equal(lastPage.isnextlast, false);
    assert.equal(lastPage.hasNextPage, false);
    assert.equal(lastPage.isLastPage, true);
});

test("question responses include saved answers or null, with media attached to media questions", () => {
    const questions = [
        { questionKey: "functional", inputType: "YES_NO" },
        { questionKey: "days_open", inputType: "NUMBER" },
        { questionKey: "site_photo", inputType: "PHOTO" },
        { questionKey: "site_video", inputType: "VIDEO" },
        { questionKey: "signed_report", inputType: "PDF" },
    ];
    const answered = attachQuestionAnswers(
        questions,
        { functional: "YES", days_open: 0 },
        [
            {
                Id: "media-id",
                questionKey: "site_photo",
                filePath: "/uploads/site.jpg",
                mediaType: "PHOTO",
            },
            {
                Id: "report-id",
                questionKey: "signed_report",
                filePath: "/uploads/signed-report.pdf",
                mediaType: "PDF",
            },
        ]
    );

    assert.deepEqual(
        answered.map((question) => question.answer),
        [
            "YES",
            0,
            [
                {
                    Id: "media-id",
                    filePath: "/uploads/site.jpg",
                    originalName: undefined,
                    mimeType: undefined,
                    mediaType: "PHOTO",
                    latitude: undefined,
                    longitude: undefined,
                    capturedAt: undefined,
                },
            ],
            null,
            [
                {
                    Id: "report-id",
                    filePath: "/uploads/signed-report.pdf",
                    originalName: undefined,
                    mimeType: undefined,
                    mediaType: "PDF",
                    latitude: undefined,
                    longitude: undefined,
                    capturedAt: undefined,
                },
            ],
        ]
    );
    assert.deepEqual(attachQuestionAnswers(questions)[0].answer, null);
});
