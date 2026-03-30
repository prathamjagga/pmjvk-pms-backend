'use strict';
//
module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('pfmsSummary', {
      Id: {
        type: Sequelize.STRING(15),
        primaryKey: true,
        allowNull: false
      },
      s_no: {
        type: Sequelize.STRING,
        allowNull: true
      },
      payment_file_name: {
        type: Sequelize.STRING,
        unique: true
      },
      bill_date_pfms: {
        type: Sequelize.DATEONLY
      },
      SanctionStatusText: {
        type: Sequelize.STRING
      },
      SanctionStatus: {
        type: Sequelize.STRING
      },
      CenterShareAmount: {
        type: Sequelize.DECIMAL(20, 4)
      },
      StateShareAmount: {
        type: Sequelize.DECIMAL(20, 4)
      },
      TotalGrossAmt: {
        type: Sequelize.DECIMAL(20, 4)
      },
      TotalNetAmt1: {
        type: Sequelize.DECIMAL(20, 4)
      },
      no_of_txn: {
        type: Sequelize.INTEGER
      },
      remark: {
        type: Sequelize.STRING
      },
      status: {
        type: Sequelize.STRING
      },
      uploadedBy: {
        type: Sequelize.STRING(15),
        references: {
          model: 'users',
          key: 'Id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.dropTable('pfmsSummary');
  }
};
