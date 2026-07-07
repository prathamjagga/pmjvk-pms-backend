const { encryptStringWithPublicKey } = require("../utils/crypto");
require("dotenv").config();

const randomId = () =>
  Math.random().toString(36).substring(2, 17);

module.exports = {
  async up(queryInterface, Sequelize) {

    const now = new Date();

    /* ---------------- ROLES ---------------- */

    const roles = [
      { Id: randomId(), name: "field-officer", label: "Field Officer", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "district-officer", label: "District Officer", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "state-officer", label: "State Officer", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "admin", label: "Admin", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "central-officer", label: "Central Officer", createdAt: now, updatedAt: now },
    ];

    await queryInterface.bulkInsert("roles", roles);

    /* ---------------- STATES ---------------- */

    const states = [
      { Id: randomId(), name: "Andhra Pradesh", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Bihar", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Delhi", createdAt: now, updatedAt: now }
    ];

    await queryInterface.bulkInsert("states", states);

    /* ---------------- DISTRICTS ---------------- */

    const districts = [
      {
        Id: randomId(),
        name: "Patna",
        stateId: states[1].Id,
        createdAt: now,
        updatedAt: now
      },
      {
        Id: randomId(),
        name: "Gaya",
        stateId: states[1].Id,
        createdAt: now,
        updatedAt: now
      },
      {
        Id: randomId(),
        name: "New Delhi",
        stateId: states[2].Id,
        createdAt: now,
        updatedAt: now
      }
    ];

    await queryInterface.bulkInsert("districts", districts);

    /* ---------------- BLOCKS ---------------- */

    const blocks = [
      {
        Id: randomId(),
        name: "Phulwari",
        label: "PHUL",
        districtId: districts[0].Id,
        createdAt: now,
        updatedAt: now
      },
      {
        Id: randomId(),
        name: "Barachatti",
        label: "BARA",
        districtId: districts[1].Id,
        createdAt: now,
        updatedAt: now
      }
    ];

    await queryInterface.bulkInsert("blocks", blocks);

    /* ---------------- SECTORS ---------------- */

    const sectors = [
      { Id: randomId(), name: "Education", label: "ED", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Health", label: "HL", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Skill Development", label: "SD", createdAt: now, updatedAt: now }
    ];

    await queryInterface.bulkInsert("sectors", sectors);

    /* ---------------- PROJECT TYPES ---------------- */

    const projectTypes = [
      { Id: randomId(), name: "Infrastructure", label: "INF", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Training", label: "TRN", createdAt: now, updatedAt: now }
    ];

    await queryInterface.bulkInsert("projectTypes", projectTypes);

    /* ---------------- PROJECT SCHEMES ---------------- */

    const projectSchemes = [
      { Id: randomId(), name: "PMJVK", label: "PMJVK", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "MSDP", label: "MSDP", createdAt: now, updatedAt: now }
    ];

    await queryInterface.bulkInsert("projectSchemes", projectSchemes);

    /* ---------------- AREA TYPES ---------------- */

    const areaTypes = [
      { Id: randomId(), name: "Urban", label: "URBAN", createdAt: now, updatedAt: now },
      { Id: randomId(), name: "Rural", label: "RURAL", createdAt: now, updatedAt: now }
    ];

    await queryInterface.bulkInsert("areaTypes", areaTypes);

    /* ---------------- FINANCIAL YEARS ---------------- */

    const financialYears = [
      {
        Id: randomId(),
        value: "2024-2025",
        startYear: 2024,
        endYear: 2025,
        isActive: true,
        sortOrder: 1,
        createdAt: now,
        updatedAt: now
      }
    ];

    await queryInterface.bulkInsert("financialYears", financialYears);

    /* ---------------- USERS ---------------- */

    const publicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    if (!publicKey) {
      throw new Error("LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY is not defined in environment variables");
    }
    const encryptedPhone = await encryptStringWithPublicKey("9999999999", publicKey);

    const user = {
      Id: randomId(),
      phoneNumber: encryptedPhone,
      name: "Test User",
      isActive: true,
      createdAt: now,
      updatedAt: now
    };

    await queryInterface.bulkInsert("users", [user]);

    /* ---------------- PROJECTS ---------------- */

    const projects = [];

    for (let i = 1; i <= 3; i++) {

      projects.push({
        Id: randomId(),
        projectUniqueId: `APED2425000${i}`,
        districtId: districts[0].Id,
        sectorId: sectors[0].Id,
        projectTypeId: projectTypes[0].Id,
        projectSchemeId: projectSchemes[0].Id,
        areaTypeId: areaTypes[0].Id,
        blockId: blocks[0].Id,
        projectTenureFromFYID: financialYears[0].Id,
        projectTenureTillFY: financialYears[0].Id,
        status: "ACTIVE",
        projectName: `Sample Project ${i}`,
        lat: 25.6,
        lng: 85.1,
        address: "Test Address",
        pincode: 800001,
        unitCount: 10,
        nUnits: 10,
        unitCost: 100000,
        year: "2025",
        visitCount: 0,
        createdBy: user.Id,
        updatedBy: user.Id,
        createdAt: now,
        updatedAt: now
      });

    }

    await queryInterface.bulkInsert("projects", projects);

    /* ---------------- USER PROJECTS ---------------- */

    const userProjects = projects.map(p => ({
      Id: randomId(),
      userId: user.Id,
      projectId: p.Id,
      status: "Assigned",
      createdAt: now,
      updatedAt: now
    }));

    await queryInterface.bulkInsert("userProjects", userProjects);

    /* ---------------- MILESTONES ---------------- */

    const milestones = [];

    projects.forEach(p => {

      for (let i = 1; i <= 3; i++) {

        milestones.push({
          Id: randomId(),
          projectId: p.Id,
          milestoneName: `Milestone ${i}`,
          milestoneDescription: "Project milestone",
          milestoneDate: now,
          status: "Pending",
          progress: 0,
          createdBy: user.Id,
          updatedBy: user.Id,
          createdAt: now,
          updatedAt: now
        });

      }

    });

    await queryInterface.bulkInsert("projectMilestones", milestones);

  },

  async down(queryInterface, Sequelize) {

    await queryInterface.bulkDelete("projectMilestones", null, {});
    await queryInterface.bulkDelete("userProjects", null, {});
    await queryInterface.bulkDelete("projects", null, {});
    await queryInterface.bulkDelete("users", null, {});
    await queryInterface.bulkDelete("financialYears", null, {});
    await queryInterface.bulkDelete("areaTypes", null, {});
    await queryInterface.bulkDelete("projectSchemes", null, {});
    await queryInterface.bulkDelete("projectTypes", null, {});
    await queryInterface.bulkDelete("sectors", null, {});
    await queryInterface.bulkDelete("blocks", null, {});
    await queryInterface.bulkDelete("districts", null, {});
    await queryInterface.bulkDelete("states", null, {});
    await queryInterface.bulkDelete("roles", null, {});

  }
};
