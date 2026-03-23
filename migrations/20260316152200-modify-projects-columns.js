'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // 1. Update projectUniqueId length to 30
    await queryInterface.changeColumn('projects', 'projectUniqueId', {
      type: Sequelize.STRING(30),
      allowNull: true,
      unique: true,
    });

    // 2. Map existing yearApproval strings to financialYears.Id
    // If yearApproval is "2024", it maps to a financialYear where startYear = 2024.
    await queryInterface.sequelize.query(`
      UPDATE projects p
      SET "yearApproval" = fy."Id"
      FROM "financialYears" fy
      WHERE p."yearApproval" ~ '^[0-9]{4}$'
      AND CAST(p."yearApproval" AS INTEGER) = fy."startYear";
    `);

    // 3. Change yearApproval to STRING(15)
    await queryInterface.changeColumn('projects', 'yearApproval', {
      type: Sequelize.STRING(15),
      allowNull: true,
    });

    // 4. Add FK constraint to financialYears.Id
    // Note: showConstraint is not standardized across dialects, but we can try to catch the error
    // or better, check if the column is already there and assume constraint is too
    try {
      await queryInterface.addConstraint('projects', {
        fields: ['yearApproval'],
        type: 'foreign key',
        name: 'fk_projects_yearApproval_financialYears_Id',
        references: {
          table: 'financialYears',
          field: 'Id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
    } catch (error) {
      if (!error.message.includes('already exists')) {
        throw error;
      }
    }
  },

  async down(queryInterface, Sequelize) {
    // 1. Remove FK constraint
    await queryInterface.removeConstraint(
      'projects',
      'fk_projects_yearApproval_financialYears_Id'
    );

    // 2. Revert yearApproval back to STRING(4)
    await queryInterface.changeColumn('projects', 'yearApproval', {
      type: Sequelize.STRING(4),
      allowNull: true,
    });

    // 3. Revert projectUniqueId length back to 12
    await queryInterface.changeColumn('projects', 'projectUniqueId', {
      type: Sequelize.STRING(12),
      allowNull: true,
      unique: true,
    });
  },
};

