"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("interestRemit");

    if (!tableDefinition.status) {
      await queryInterface.addColumn("interestRemit", "status", {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: "refStatuses",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }

    // Existing interest remits are treated as already approved.
    await queryInterface.sequelize.query(`
      UPDATE "interestRemit" ir
      SET "status" = rs."Id"
      FROM "refStatuses" rs
      WHERE rs."name" = 'APPROVED'
        AND (ir."status" IS NULL OR ir."status" IS DISTINCT FROM rs."Id")
    `);
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("interestRemit");

    if (tableDefinition.status) {
      await queryInterface.removeColumn("interestRemit", "status");
    }
  },
};
