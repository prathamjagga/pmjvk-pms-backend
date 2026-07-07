const { encryptStringWithPublicKey } = require("../utils/crypto");
require("dotenv").config();
const bcrypt = require("bcryptjs");
const utils = require("../utils/generateUniqueId");
const randomId = () => utils.genrateUUI();

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    // Seed only these roles
    const roles = [
      { Id: randomId(), name: "Admin", label: "Admin", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "IA (Implementing Agency)", label: "IA (Implementing Agency)", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "District", label: "District", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "State", label: "State", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Ministry", label: "Ministry", createdAt: now, updatedAt: now },
    ];

    await queryInterface.bulkInsert("roles", roles);

    const [adminRole, iaRole, districtRole, stateRole, ministryRole] = roles;

    // Common password hash for all seeded users (Password@123)
    const passwordHash = bcrypt.hashSync("Password@123", 10);

    const users = [
      {
        Id: randomId(),
        firstName: "Admin",
        lastName: "User",
        username: "admin",
        email: "admin@example.com",
        phoneNumber: "9990000001",
        passwordHash,
        roleId: adminRole.Id,
        stateId: null,
        districtId: null,
        blockId: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        firstName: "IA",
        lastName: "User",
        username: "ia_user",
        email: "ia@example.com",
        phoneNumber: "9990000002",
        passwordHash,
        roleId: iaRole.Id,
        stateId: null,
        districtId: null,
        blockId: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        firstName: "District",
        lastName: "User",
        username: "district_user",
        email: "district@example.com",
        phoneNumber: "9990000003",
        passwordHash,
        roleId: districtRole.Id,
        stateId: null,
        districtId: null,
        blockId: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        firstName: "State",
        lastName: "User",
        username: "state_user",
        email: "state@example.com",
        phoneNumber: "9990000004",
        passwordHash,
        roleId: stateRole.Id,
        stateId: null,
        districtId: null,
        blockId: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        Id: randomId(),
        firstName: "Ministry",
        lastName: "User",
        username: "ministry_user",
        email: "ministry@example.com",
        phoneNumber: "9990000005",
        passwordHash,
        roleId: ministryRole.Id,
        stateId: null,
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

    for (const user of users) {
      if (user.phoneNumber) {
        user.phoneNumber = await encryptStringWithPublicKey(user.phoneNumber, publicKey);
      }
    }

    await queryInterface.bulkInsert("users", users);
  },

  async down(queryInterface, Sequelize) {
    const { Op } = Sequelize;

    // Remove seeded users
    await queryInterface.bulkDelete(
      "users",
      {
        username: {
          [Op.in]: ["admin", "ia_user", "district_user", "state_user", "ministry_user"],
        },
      },
      {}
    );

    // Remove seeded roles
    await queryInterface.bulkDelete(
      "roles",
      {
        name: {
          [Op.in]: ["Admin", "IA", "District", "State", "Ministry"],
        },
      },
      {}
    );
  },
};

