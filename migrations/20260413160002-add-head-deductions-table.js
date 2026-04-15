"use strict";

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable("headDeductions", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      name: {
        type: Sequelize.STRING(200),
        allowNull: false,
      },
      type: {
        type: Sequelize.ENUM("PERCENTAGE", "FIXED"),
        allowNull: false,
        defaultValue: "PERCENTAGE",
      },
      rate: {
        // Default rate for PERCENTAGE type (e.g. 2.00 means 2%)
        // For FIXED type, this can be null (user enters amount at voucher time)
        type: Sequelize.DECIMAL(5, 2),
        allowNull: true,
      },
      isActive: {
        type: Sequelize.BOOLEAN,
        defaultValue: true,
        allowNull: false,
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW"),
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn("NOW"),
      },
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.dropTable("headDeductions");
    // Also drop the ENUM type for PostgreSQL
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_headDeductions_type";'
    );
  },
};
