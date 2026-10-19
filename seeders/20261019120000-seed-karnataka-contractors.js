"use strict";
const utils = require("../utils/generateUniqueId");

const karnatakaContractors = [
  {
    name: "Karnataka Rural Infrastructure Development Ltd (KRIDL)",
    type: "State Corporation",
    category: "Civil Infrastructure",
    mobile: "9845012345",
    email: "kridl.pmjvk@karnataka.gov.in",
    address: "Gramina Abhivrudhi Bhavana, Ananda Rao Circle, Bengaluru, Karnataka - 560009",
    panNumber: "AAACK1234K",
    gstNumber: "29AAACK1234K1Z5",
    tinNumber: "TIN290001",
    accountNumber: "50100456789012",
    accountHolderName: "Karnataka Rural Infrastructure Development Ltd",
    ifscCode: "SBIN0040012",
    bankName: "State Bank of India",
  },
  {
    name: "Karnataka State Construction Corporation Ltd",
    type: "Public Limited",
    category: "Civil Infrastructure",
    mobile: "9845098765",
    email: "kscc.pmjvk@karnataka.gov.in",
    address: "Indiranagar 100ft Road, Bengaluru, Karnataka - 560038",
    panNumber: "AAACK5678L",
    gstNumber: "29AAACK5678L1Z1",
    tinNumber: "TIN290002",
    accountNumber: "918020012345678",
    accountHolderName: "Karnataka State Construction Corporation Ltd",
    ifscCode: "CNRB0000123",
    bankName: "Canara Bank",
  },
];

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // 1. Look up Karnataka state
    const [states] = await queryInterface.sequelize.query(
      `SELECT "Id" FROM "states" WHERE UPPER("name") = 'KARNATAKA' LIMIT 1`
    );
    const karnatakaStateId = states?.[0]?.Id || "ef374f4fb151418";

    const names = karnatakaContractors.map((c) => c.name);
    // Remove existing to avoid duplicates on re-run
    await queryInterface.bulkDelete("contractors", { contractorName: names }, {});

    const now = new Date();
    const rows = karnatakaContractors.map((c) => ({
      Id: utils.genrateUUI(),
      contractorName: c.name,
      contractorType: c.type,
      contractorCategory: c.category,
      mobile: c.mobile,
      email: c.email,
      address: c.address,
      panNumber: c.panNumber,
      gstNumber: c.gstNumber,
      tinNumber: c.tinNumber,
      accountNumber: c.accountNumber,
      accountHolderName: c.accountHolderName,
      ifscCode: c.ifscCode,
      bankName: c.bankName,
      stateId: karnatakaStateId,
      status: "Active",
      createdBy: "ADMIN001",
      updatedBy: "ADMIN001",
      approvedBy: "SUPERVISOR01",
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    }));

    await queryInterface.bulkInsert("contractors", rows, {});
  },

  down: async (queryInterface, Sequelize) => {
    const names = karnatakaContractors.map((c) => c.name);
    await queryInterface.bulkDelete("contractors", { contractorName: names }, {});
  },
};
