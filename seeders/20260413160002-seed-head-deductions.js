"use strict";
const utils = require("../utils/generateUniqueId");

const deductions = [
  // Statutory Deductions
  { name: "Income Tax (TDS)",         category: "Statutory",    type: "PERCENTAGE", rate: 2.00 },
  { name: "GST TDS",                  category: "Statutory",    type: "PERCENTAGE", rate: 2.00 },
  { name: "Labour Cess (BOCW)",       category: "Statutory",    type: "PERCENTAGE", rate: 1.00 },
  { name: "Royalty",                  category: "Statutory",    type: "PERCENTAGE", rate: 1.00 },

  // Contractual Deductions
  { name: "Security Deposit",         category: "Contractual",  type: "PERCENTAGE", rate: 5.00 },
  { name: "Performance Security",     category: "Contractual",  type: "PERCENTAGE", rate: 3.00 }, // Standard GoI procurement rate
  { name: "Mobilization Advance Recovery", category: "Contractual", type: "PERCENTAGE", rate: 10.00 }, // Standard recovery rate from RA bills
  { name: "Penalty / LD",             category: "Contractual",  type: "FIXED",      rate: null },

  // PMJVK-Specific / Rule-Based
  { name: "Non-admissible Items",     category: "PMJVK Rule",   type: "FIXED",      rate: null },
  { name: "Excess over Approved Cost", category: "PMJVK Rule",   type: "FIXED",      rate: null },
  { name: "Deviation without Approval", category: "PMJVK Rule",   type: "FIXED",      rate: null },

  // Technical
  { name: "Quality / Measurement Cuts", category: "Technical",   type: "FIXED",      rate: null },
];

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // Clear all existing
    await queryInterface.bulkDelete("headDeductions", {}, {});

    const now = new Date();
    const rows = deductions.map((d) => ({
      Id: utils.genrateUUI(),
      name: d.name,
      category: d.category,
      type: d.type,
      rate: d.rate,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }));
    await queryInterface.bulkInsert("headDeductions", rows, {});
  },

  down: async (queryInterface, Sequelize) => {
    const names = deductions.map((d) => d.name);
    await queryInterface.bulkDelete("headDeductions", { name: names }, {});
  },
};
