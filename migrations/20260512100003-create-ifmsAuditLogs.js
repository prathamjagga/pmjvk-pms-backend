"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("ifmsAuditLogs", {
      Id: {
        type: Sequelize.STRING(15),
        allowNull: false,
        primaryKey: true,
      },
      entityType: {
        type: Sequelize.STRING(50),
        allowNull: false,
        comment: "e.g. VOUCHER, APPROVAL",
      },
      entityId: {
        type: Sequelize.STRING(15),
        allowNull: false,
      },
      action: {
        type: Sequelize.STRING(100),
        allowNull: false,
        comment: "e.g. VOUCHER_DRAFTED, VOUCHER_SUBMITTED, APPROVAL_QUERY_RAISED",
      },
      actorId: {
        type: Sequelize.STRING(15),
        allowNull: true,
      },
      beforeState: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      afterState: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
      },
    });

    await queryInterface.addIndex("ifmsAuditLogs", ["entityType", "entityId"], {
      name: "ifms_audit_entity_idx",
    });
    await queryInterface.addIndex("ifmsAuditLogs", ["actorId"], {
      name: "ifms_audit_actor_idx",
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("ifmsAuditLogs");
  },
};
