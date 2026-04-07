"use strict";

const ANNOUNCEMENT_IDS = {
  guidelines: "anncmnt00000001",
  review: "anncmnt00000002",
  sanction: "anncmnt00000003",
  meeting: "anncmnt00000004",
};

module.exports = {
  async up(queryInterface, Sequelize) {
    const { Op } = Sequelize;
    await queryInterface.bulkDelete(
      "announcements",
      {
        Id: {
          [Op.in]: [
            ANNOUNCEMENT_IDS.guidelines,
            ANNOUNCEMENT_IDS.review,
            ANNOUNCEMENT_IDS.sanction,
            ANNOUNCEMENT_IDS.meeting,
          ],
        },
      },
      {}
    );

    await queryInterface.bulkInsert("announcements", [
      {
        Id: ANNOUNCEMENT_IDS.guidelines,
        createdAt: new Date("2024-01-15T00:00:00.000Z"),
        updatedAt: new Date("2024-01-15T00:00:00.000Z"),
        category: "Guidelines",
        attachmentUrl: "https://pmjvk.minorityaffairs.gov.in/assets/site/main/frontend/pdf/PMJVK_Guidelines.pdf",
        heading: "New Guidelines Released for PMJVK Implementation 2024-25",
      },
      {
        Id: ANNOUNCEMENT_IDS.review,
        createdAt: new Date("2024-01-12T00:00:00.000Z"),
        updatedAt: new Date("2024-01-12T00:00:00.000Z"),
        category: "Review",
        heading:
          "Ministry Reviews Progress of Ongoing Projects in North Eastern States",
      },
      {
        Id: ANNOUNCEMENT_IDS.sanction,
        createdAt: new Date("2024-01-10T00:00:00.000Z"),
        updatedAt: new Date("2024-01-10T00:00:00.000Z"),
        category: "Sanction",
        heading: "Rs. 500 Crore Sanctioned for Education Infrastructure in MCAs",
      },
      {
        Id: ANNOUNCEMENT_IDS.meeting,
        createdAt: new Date("2024-01-08T00:00:00.000Z"),
        updatedAt: new Date("2024-01-08T00:00:00.000Z"),
        category: "Meeting",
        heading:
          "State-Level Coordination Committee Meeting Scheduled for February",
      },
    ]);
  },

  async down(queryInterface, Sequelize) {
    const { Op } = Sequelize;
    await queryInterface.bulkDelete(
      "announcements",
      {
        Id: {
          [Op.in]: [
            ANNOUNCEMENT_IDS.guidelines,
            ANNOUNCEMENT_IDS.review,
            ANNOUNCEMENT_IDS.sanction,
            ANNOUNCEMENT_IDS.meeting,
          ],
        },
      },
      {}
    );
  },
};

