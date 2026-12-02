"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableName = "project_uc_reconciliation_history";
    await queryInterface.createTable(tableName, {
      id: {
        type: Sequelize.BIGINT,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false,
      },
      project_id: {
        type: Sequelize.STRING(15),
        allowNull: false,
      },
      project_unique_id: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      certificate_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      reconciliation_id: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      previous_central_uc: {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: false,
      },
      new_central_uc: {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: false,
      },
      previous_state_uc: {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: false,
      },
      new_state_uc: {
        type: Sequelize.DECIMAL(20, 4),
        allowNull: false,
      },
      remarks: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      uc_document: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      updated_by: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });

    const indexName = "project_uc_reconciliation_history_project_created_idx";
    await queryInterface.addIndex(tableName, ["project_id", "created_at"], {
      name: indexName,
    });
  },

  async down(queryInterface) {
    const tableName = "project_uc_reconciliation_history";
    await queryInterface.dropTable(tableName);
  },
};
