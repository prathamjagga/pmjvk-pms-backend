"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDefinition = await queryInterface.describeTable("motherSanction");

    if (!tableDefinition.status) {
      await queryInterface.addColumn("motherSanction", "status", {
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

    // Existing mother sanctions are treated as already approved.
    await queryInterface.sequelize.query(`
      UPDATE "motherSanction" ms
      SET "status" = rs."Id"
      FROM "refStatuses" rs
      WHERE rs."name" = 'APPROVED'
        AND (ms."status" IS NULL OR ms."status" IS DISTINCT FROM rs."Id")
    `);
  },

  async down(queryInterface) {
    const tableDefinition = await queryInterface.describeTable("motherSanction");

    if (tableDefinition.status) {
      await queryInterface.removeColumn("motherSanction", "status");
    }
  },
};
