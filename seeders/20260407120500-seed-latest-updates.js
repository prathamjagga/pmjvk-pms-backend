"use strict";

const LATEST_UPDATE_IDS = {
  upd1: "ltupdt000000001",
  upd2: "ltupdt000000002",
  upd3: "ltupdt000000003",
  upd4: "ltupdt000000004",
};

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.bulkInsert("latestUpdates", [
      {
        Id: LATEST_UPDATE_IDS.upd1,
        heading: "Workshop on project implementation scheduled for State Nodal Officers",
        url: "https://pmjvk.minorityaffairs.gov.in/assets/site/main/frontend/pdf/PMJVK_Guidelines.pdf",
        date: "2026-04-07",
        createdBy: null,
        updatedBy: null,
        createdAt: new Date("2026-04-07T00:00:00.000Z"),
        updatedAt: new Date("2026-04-07T00:00:00.000Z"),
      },
      {
        Id: LATEST_UPDATE_IDS.upd2,
        heading: "Last date for quarterly progress report submission: 31st March 2026",
        url: "https://pmjvk.minorityaffairs.gov.in/assets/site/main/frontend/pdf/PMJVK_Guidelines.pdf",
        date: "2026-04-07",
        createdBy: null,
        updatedBy: null,
        createdAt: new Date("2026-04-07T00:00:00.000Z"),
        updatedAt: new Date("2026-04-07T00:00:00.000Z"),
      },
      {
        Id: LATEST_UPDATE_IDS.upd3,
        heading: "New project proposals invited for FY 2025-26",
        url: "https://pmjvk.minorityaffairs.gov.in/assets/site/main/frontend/pdf/PMJVK_Guidelines.pdf",
        date: "2026-04-07",
        createdBy: null,
        updatedBy: null,
        createdAt: new Date("2026-04-07T00:00:00.000Z"),
        updatedAt: new Date("2026-04-07T00:00:00.000Z"),
      },
      {
        Id: LATEST_UPDATE_IDS.upd4,
        heading: "Online monitoring system upgraded with new features",
        url: "https://pmjvk.minorityaffairs.gov.in/assets/site/main/frontend/pdf/PMJVK_Guidelines.pdf",
        date: "2026-04-07",
        createdBy: null,
        updatedBy: null,
        createdAt: new Date("2026-04-07T00:00:00.000Z"),
        updatedAt: new Date("2026-04-07T00:00:00.000Z"),
      },
    ]);
  },

  async down(queryInterface, Sequelize) {
    const { Op } = Sequelize;
    await queryInterface.bulkDelete(
      "latestUpdates",
      {
        Id: {
          [Op.in]: Object.values(LATEST_UPDATE_IDS),
        },
      },
      {}
    );
  },
};

