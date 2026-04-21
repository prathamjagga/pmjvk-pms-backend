"use strict";

const utils = require("../utils/generateUniqueId");
const randomId = () => utils.genrateUUI();


module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    /* ---------------- LAND AREA UNITS ---------------- */

    const landAreaUnits = [
      { Id: randomId(), name: "Acre", label: "Acre", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Hectare", label: "Hectare", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Square Meter", label: "Square Meter", createdAt: now, updatedAt: now },
    ];

    await queryInterface.bulkInsert("landAreaUnits", landAreaUnits);

    /* ---------------- PROMOTER TYPES ---------------- */

    const promoterTypes = [
      { Id: randomId(), name: "Central Government", label: "Central Government", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "State Government", label: "State Government", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Local Body", label: "Local Body", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Private Entity", label: "Private Entity", createdAt: now, updatedAt: now },
    ];

    await queryInterface.bulkInsert("promoterTypes", promoterTypes);

    /* ---------------- TENDER TYPES ---------------- */

    const tenderTypes = [
      { Id: randomId(), name: "E-Tender", label: "E-Tender", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Limited Tender", label: "Limited Tender", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Open Tender", label: "Open Tender", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Single Tender", label: "Single Tender", createdAt: now, updatedAt: now },
    ];

    await queryInterface.bulkInsert("tenderTypes", tenderTypes);

    /* ---------------- TENDER STATUSES ---------------- */

    const tenderStatuses = [
      { Id: randomId(), name: "Draft", label: "Draft", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Published", label: "Published", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Bid Received", label: "Bid Received", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Under Evaluation", label: "Under Evaluation", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Awarded", label: "Awarded", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Cancelled", label: "Cancelled", createdAt: now, updatedAt: now },
    ];

    await queryInterface.bulkInsert("tenderStatuses", tenderStatuses);

    /* ---------------- ORGANIZATION TYPES ---------------- */

    const organizationTypes = [
      {
        Id: randomId(),
        name: "Government Department",
        label: "Government Department",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        name: "Public Sector Undertaking",
        label: "Public Sector Undertaking",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        name: "Non-Governmental Organisation",
        label: "Non-Governmental Organisation",
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        name: "Private Company",
        label: "Private Company",
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("organizationTypes", organizationTypes);

    /* ---------------- LINE MINISTERIES ---------------- */

    const lineMinisteries = [
      {
        Id: randomId(),
        name: "Ministry of Health and Family Welfare",
        label: "Ministry of Health and Family Welfare",
        remarks: null,
        forwardedTo: null,
        status: null,
        commentId: null,
        omDate: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        name: "Ministry of Education",
        label: "Ministry of Education",
        remarks: null,
        forwardedTo: null,
        status: null,
        commentId: null,
        omDate: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        name: "Ministry of Housing and Urban Affairs",
        label: "Ministry of Housing and Urban Affairs",
        remarks: null,
        forwardedTo: null,
        status: null,
        commentId: null,
        omDate: null,
        createdAt: now,
        updatedAt: now,
      },
    ];

    await queryInterface.bulkInsert("lineMinisteries", lineMinisteries);
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete("lineMinisteries", null, {});
    await queryInterface.bulkDelete("organizationTypes", null, {});
    await queryInterface.bulkDelete("tenderStatuses", null, {});
    await queryInterface.bulkDelete("tenderTypes", null, {});
    await queryInterface.bulkDelete("promoterTypes", null, {});
    await queryInterface.bulkDelete("landAreaUnits", null, {});
  },
};

