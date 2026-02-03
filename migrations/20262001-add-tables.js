"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {

    /* ===============================
       1. USERS
    =============================== */
    await queryInterface.createTable("users", {
      Id: {
        type: Sequelize.STRING(15),
        primaryKey: true,
        allowNull: false,
      },
      phoneNumber: {
        type: Sequelize.STRING(15),
        allowNull: false,
        unique: true,
      },
      name: Sequelize.STRING(150),
      isActive: {
        type: Sequelize.BOOLEAN,
        defaultValue: true,
      },
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });

    /* ===============================
       2. PROJECTS
    =============================== */
    await queryInterface.createTable("projects", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      projectUniqueId: Sequelize.STRING(12),
      districtId: Sequelize.STRING(15),
      sectorId: Sequelize.STRING(15),
      projectTypeId: Sequelize.STRING(15),
      unitCount: Sequelize.INTEGER,
      projectName: Sequelize.STRING(255),
      status: Sequelize.STRING(25),
      address: Sequelize.TEXT,
      lat: {
        type: Sequelize.DECIMAL(9, 6),
        allowNull: true,
      },
      lng: {
        type: Sequelize.DECIMAL(9, 6),
        allowNull: true,
      },
      createdBy: Sequelize.STRING(15),
      updatedBy: Sequelize.STRING(15),
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });

    /* ===============================
       3. USER PROJECTS (MAPPING)
    =============================== */
    await queryInterface.createTable("userProjects", {
      Id: {
        type: Sequelize.STRING(15),
        primaryKey: true,
        allowNull: false,
      },
      userId: {
        type: Sequelize.STRING(15),
        allowNull: false,
      },
      projectId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "projects",
          key: "Id",
        },
        onDelete: "CASCADE",
        onUpdate: "CASCADE",
      },
      status: Sequelize.STRING(25),
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });

    await queryInterface.addIndex("userProjects", ["projectId"], {
    unique: true,
    });

    /* ===============================
       4. PROJECT MILESTONES
    =============================== */
    await queryInterface.createTable("projectMilestones", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      projectId: {
        type: Sequelize.STRING(15),
        allowNull: false,
        references: {
          model: "projects",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      },
      milestoneName: {
        type: Sequelize.STRING(150),
        allowNull: false,
      },
      milestoneDescription: Sequelize.TEXT,
      milestoneDate: Sequelize.DATE,
      status: Sequelize.STRING(25),
      createdBy: Sequelize.STRING(15),
      updatedBy: Sequelize.STRING(15),
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });

    await queryInterface.addIndex("projectMilestones", ["projectId"]);

    /* ===============================
       5. VOUCHERS
    =============================== */
    await queryInterface.createTable("vouchers", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      voucherNumber: Sequelize.STRING(15),
      projectId: Sequelize.STRING(15),
      status: Sequelize.STRING(25),
      createdBy: Sequelize.STRING(15),
      updatedBy: Sequelize.STRING(15),
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });

    /* ===============================
       6. OTPS
    =============================== */
    await queryInterface.createTable("otps", {
      Id: {
        type: Sequelize.STRING(15),
        primaryKey: true,
        allowNull: false,
      },
      phoneNumber: {
        type: Sequelize.STRING(15),
        allowNull: false,
      },
      otp: {
        type: Sequelize.STRING(6),
        allowNull: false,
      },
      isUsed: {
        type: Sequelize.BOOLEAN,
        defaultValue: false,
      },
      expiresAt: Sequelize.DATE,
      createdAt: { allowNull: false, type: Sequelize.DATE },
      updatedAt: { allowNull: false, type: Sequelize.DATE },
    });

    await queryInterface.addIndex("otps", ["phoneNumber"]);
  },

  async down(queryInterface) {
    await queryInterface.dropTable("otps");
    await queryInterface.dropTable("vouchers");
    await queryInterface.dropTable("projectMilestones");
    await queryInterface.dropTable("userProjects");
    await queryInterface.dropTable("projects");
    await queryInterface.dropTable("users");
  },
};
