"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableExists = await queryInterface.tableExists("projectDynamicFields");
    if (!tableExists) {
      await queryInterface.createTable("projectDynamicFields", {
        Id: {
          type: Sequelize.STRING(15),
          allowNull: false,
          primaryKey: true,
        },
        sectorId: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        projectTypeId: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        projectSubTypeId: {
          type: Sequelize.STRING(15),
          allowNull: true,
        },
        fieldName: {
          type: Sequelize.STRING(500),
          allowNull: true,
        },
        fieldType: {
          type: Sequelize.STRING(50),
          allowNull: true,
        },
        isRequired: {
          type: Sequelize.BOOLEAN,
          allowNull: true,
        },
        maxNumericValue: {
          type: Sequelize.DECIMAL(20, 4),
          allowNull: true,
        },
        maxLength: {
          type: Sequelize.INTEGER,
          allowNull: true,
        },
        options: {
          type: Sequelize.ARRAY(Sequelize.STRING),
          allowNull: true,
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false,
        },
      });
    }
  },

  async down(queryInterface) {
    const tableExists = await queryInterface.tableExists("projectDynamicFields");
    if (tableExists) {
      await queryInterface.dropTable("projectDynamicFields");
    }
  },
};
