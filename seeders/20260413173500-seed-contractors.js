"use strict";
const utils = require("../utils/generateUniqueId");

const contractors = [
  {
    name: "National Building Construction Corporation (NBCC)",
    type: "PSU",
    category: "Civil Infrastructure",
    accountNumber: "100099887766",
    ifscCode: "SBIN0000001",
    bankName: "State Bank of India",
    panNumber: "AAACN1234F",
    stateName: "DELHI",
  },
  {
    name: "U.P. Rajkiya Nirman Nigam Ltd (UPRNN)",
    type: "State Govt Undertaking",
    category: "Civil Works",
    accountNumber: "200088776655",
    ifscCode: "PUNB0000123",
    bankName: "Punjab National Bank",
    panNumber: "AAACU2345G",
    stateName: "UTTAR PRADESH",
  },
  {
    name: "Minority Development & Finance Corporation",
    type: "State Corporation",
    category: "Social Implementation",
    accountNumber: "300077665544",
    ifscCode: "BARB0000333",
    bankName: "Bank of Baroda",
    panNumber: "AAACM3456H",
    stateName: "BIHAR",
  },
  {
    name: "Al-Ameen Educational & Welfare Trust",
    type: "NGO",
    category: "Skill Development",
    accountNumber: "400066554433",
    ifscCode: "ICIC0000111",
    bankName: "ICICI Bank",
    panNumber: "AAACT4567I",
    stateName: "KARNATAKA",
  },
  {
    name: "Hindustan Steelworks Construction Ltd (HSCL)",
    type: "PSU",
    category: "Civil Works",
    accountNumber: "500055443322",
    ifscCode: "HDFC0000456",
    bankName: "HDFC Bank",
    panNumber: "AAACH5678J",
    stateName: "DELHI",
  },
  {
    name: "Karnataka Rural Infrastructure Development Ltd (KRIDL)",
    type: "State Corporation",
    category: "Civil Infrastructure",
    accountNumber: "50100456789012",
    ifscCode: "SBIN0040012",
    bankName: "State Bank of India",
    panNumber: "AAACK1234K",
    stateName: "KARNATAKA",
  },
  {
    name: "Karnataka State Construction Corporation Ltd",
    type: "Public Limited",
    category: "Civil Infrastructure",
    accountNumber: "918020012345678",
    ifscCode: "CNRB0000123",
    bankName: "Canara Bank",
    panNumber: "AAACK5678L",
    stateName: "KARNATAKA",
  },
];

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // Lookup states to dynamically bind stateId
    const [states] = await queryInterface.sequelize.query(
      `SELECT "Id", UPPER("name") as name FROM "states"`
    );
    const stateMap = new Map((states || []).map((s) => [s.name, s.Id]));

    const names = contractors.map((c) => c.name);
    // Remove existing to avoid duplicates
    await queryInterface.bulkDelete("contractors", { contractorName: names }, {});

    const now = new Date();
    const rows = contractors.map((c, index) => {
      const stateId = stateMap.get(String(c.stateName).toUpperCase()) || null;
      return {
        Id: utils.genrateUUI(),
        contractorName: c.name,
        contractorType: c.type,
        contractorCategory: c.category,
        mobile: `9${Math.floor(100000000 + Math.random() * 900000000)}`,
        email: c.name.toLowerCase().replace(/[^a-z0-9]/g, ".") + "@example.com",
        address: `${100 + index}, Business Park, Sector ${index + 1}, ${c.stateName || "India"}`,
        panNumber: c.panNumber,
        gstNumber: `29${c.panNumber}1Z${index % 10}`,
        tinNumber: `TIN${100000 + index}`,
        accountNumber: c.accountNumber,
        accountHolderName: c.name,
        ifscCode: c.ifscCode,
        bankName: c.bankName,
        stateId,
        status: "Active",
        createdBy: "ADMIN001",
        updatedBy: "ADMIN001",
        approvedBy: "SUPERVISOR01",
        approvedAt: now,
        createdAt: now,
        updatedAt: now,
      };
    });
    await queryInterface.bulkInsert("contractors", rows, {});
  },

  down: async (queryInterface, Sequelize) => {
    const names = contractors.map((c) => c.name);
    await queryInterface.bulkDelete("contractors", { contractorName: names }, {});
  },
};
