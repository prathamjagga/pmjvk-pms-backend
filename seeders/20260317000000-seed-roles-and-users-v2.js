const { encryptStringWithPublicKey } = require("../utils/crypto");
require("dotenv").config();
const bcrypt = require("bcryptjs");
const utils = require("../utils/generateUniqueId");
const randomId = () => utils.genrateUUI();

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    // Specific Role IDs from screenshots
    const roleMap = {
      MA: "kjoeuf8r04fvgf",
      CA: "cdkiur94f4jf04",
      IA: "kncky8ruic99c",
      DA: "bs7yeihd8yesj",
      SA: "bjbxsjd8e8dh",
    };

    const roles = [
      { Id: roleMap.SA, name: "State Agency", label: "SA", createdAt: now, updatedAt: now },
      { Id: roleMap.DA, name: "District Agency", label: "DA", createdAt: now, updatedAt: now },
      { Id: roleMap.CA, name: "Cubastion Admin", label: "CA", createdAt: now, updatedAt: now },
      { Id: roleMap.MA, name: "Ministry Admin", label: "MA", createdAt: now, updatedAt: now },
      { Id: roleMap.IA, name: "Implementing Agency", label: "IA", createdAt: now, updatedAt: now },
    ];

    // Insert roles using bulkInsert with update on duplicate key (if supported) or just delete first
    for (const role of roles) {
      const [existing] = await queryInterface.sequelize.query(
        `SELECT "Id" FROM "roles" WHERE "Id" = '${role.Id}'`
      );
      if (existing.length === 0) {
        await queryInterface.bulkInsert("roles", [role]);
      }
    }

    // Master data IDs from current database
    const stateId = "db7479101f4f448"; // ANDHRA PRADESH
    const districtId = "3ed7d123b119404"; // Y.S.R.

    const users = [
      {
        Id: randomId(),
        firstName: "Ministry",
        lastName: "Admin",
        name: "Ministry Admin",
        username: "admin",
        email: "admin@example.com",
        phoneNumber: "9990000001",
        passwordHash: "admin", // Using plain text as per screenshot
        roleId: roleMap.MA,
        stateId: stateId,
        districtId: null,
        blockId: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        firstName: "Cubastion",
        lastName: "Admin",
        name: "Cubastion Admin",
        username: "cubadmin",
        email: "cubadmin@example.com",
        phoneNumber: "9990000002",
        passwordHash: "cub#123", // Using plain text as per screenshot
        roleId: roleMap.CA,
        stateId: "3ob2jrikvjo", // Using specific ID from screenshot for mapping consistency if it exists, otherwise use stateId
        districtId: null,
        blockId: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        firstName: "Implementing",
        lastName: "Agency",
        name: "Implementing Agency",
        username: "implementing_agency",
        email: "ia@example.com",
        phoneNumber: "9990000003",
        passwordHash: "admin",
        roleId: roleMap.IA,
        stateId: stateId,
        districtId: null,
        blockId: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        firstName: "District",
        lastName: "Agency",
        name: "District Agency",
        username: "district_agency",
        email: "da@example.com",
        phoneNumber: "9990000004",
        passwordHash: "admin",
        roleId: roleMap.DA,
        stateId: "3ob2jrikvjo",
        districtId: districtId,
        blockId: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        firstName: "State",
        lastName: "Agency",
        name: "State Agency",
        username: "state_agency",
        email: "sa@example.com",
        phoneNumber: "9990000005",
        passwordHash: "admin",
        roleId: roleMap.SA,
        stateId: stateId,
        districtId: null,
        blockId: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ];

    const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    if (!publicKey) {
      throw new Error("LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is not defined in environment variables");
    }

    // Some IDs in the screenshot might not exist in the current DB (e.g. 3ob2jrikvjo)
    // Let's ensure stateId is valid for all
    for (const user of users) {
       // Check if stateId exists
       const [stateExists] = await queryInterface.sequelize.query(
         `SELECT "Id" FROM "states" WHERE "Id" = '${user.stateId}'`
       );
       if (stateExists.length === 0) {
         user.stateId = stateId;
       }
       
       if (user.phoneNumber) {
         user.phoneNumber = await encryptStringWithPublicKey(user.phoneNumber, publicKey);
       }
       
       // Delete existing user with same username to avoid unique constraint error
       await queryInterface.bulkDelete("users", { username: user.username }, {});
    }

    await queryInterface.bulkInsert("users", users);
  },

  async down(queryInterface, Sequelize) {
    const { Op } = Sequelize;

    await queryInterface.bulkDelete(
      "users",
      {
        username: {
          [Op.in]: ["admin", "cubadmin", "implementing_agency", "district_agency", "state_agency"],
        },
      },
      {}
    );

    await queryInterface.bulkDelete(
      "roles",
      {
        Id: {
          [Op.in]: ["kjoeuf8r04fvgf", "cdkiur94f4jf04", "kncky8ruic99c", "bs7yeihd8yesj", "bjbxsjd8e8dh"],
        },
      },
      {}
    );
  },
};
