'use strict';
//
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('pfmsData', {
      Id: {
        type: Sequelize.STRING(15),
        primaryKey: true,
        allowNull: false
      },
      stateName: {
        type: Sequelize.STRING
      },
      districtName: {
        type: Sequelize.STRING
      },
      unique_txn_id: {
        type: Sequelize.STRING,
        unique: true
      },
      beneficiary_name: {
        type: Sequelize.STRING
      },
      account_no: {
        type: Sequelize.STRING
      },
      ifsc_code: {
        type: Sequelize.STRING
      },
      payment_file_name: {
        type: Sequelize.STRING
      },
      bill_date_pfms: {
        type: Sequelize.DATEONLY
      },
      gross_amount: {
        type: Sequelize.DECIMAL(20, 4)
      },
      net_amount: {
        type: Sequelize.DECIMAL(20, 4)
      },
      topup: {
        type: Sequelize.DECIMAL(20, 4)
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

    // We can also add an index on payment_file_name and unique_txn_id for faster JOINS.
    await queryInterface.addIndex('pfmsData', ['unique_txn_id']);
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('pfmsData');
  }
};
