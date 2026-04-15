"use strict";
const utils = require("../utils/generateUniqueId");

const contractors = [
  {
    name: "M/S A.K. Construction",
    accountNumber: "123456789012",
    ifscCode: "SBIN0001234",
    bankName: "State Bank of India",
    panNumber: "ABCDE1234F",
  },
  {
    name: "Bharat Infrastructure Group",
    accountNumber: "987654321098",
    ifscCode: "HDFC0000456",
    bankName: "HDFC Bank",
    panNumber: "BCDEF2345G",
  },
  {
    name: "Global Builders & Engineers",
    accountNumber: "554433221100",
    ifscCode: "ICIC0000111",
    bankName: "ICICI Bank",
    panNumber: "CDEFG3456H",
  },
  {
    name: "Minority Welfare Developers",
    accountNumber: "112233445566",
    ifscCode: "PUNB0000222",
    bankName: "Punjab National Bank",
    panNumber: "DEFGH4567I",
  },
  {
    name: "Reliable Contractors Ltd",
    accountNumber: "778899001122",
    ifscCode: "BARB0000333",
    bankName: "Bank of Baroda",
    panNumber: "EFGHI5678J",
  },
];

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // Clear existing to avoid duplicates
    await queryInterface.bulkDelete("contractors", {}, {});

    const now = new Date();
    const rows = contractors.map((c) => ({
      Id: utils.genrateUUI(),
      name: c.name,
      accountNumber: c.accountNumber,
      ifscCode: c.ifscCode,
      bankName: c.bankName,
      panNumber: c.panNumber,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }));
    await queryInterface.bulkInsert("contractors", rows, {});
  },

  down: async (queryInterface, Sequelize) => {
    const names = contractors.map((c) => c.name);
    await queryInterface.bulkDelete("contractors", { name: names }, {});
  },
};
