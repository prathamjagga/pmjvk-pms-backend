"use strict";

// Earlier values of every row updated/deleted through the app (see utils/changeLogger.js),
// kept so a change can be traced and reverted.

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const normalized = tables.map((t) =>
      typeof t === "string" ? t : t.tableName || t.table_name || String(t)
    );
    if (normalized.includes("dataChangeLogs")) return;

    await queryInterface.createTable("dataChangeLogs", {
      id: { type: Sequelize.BIGINT, autoIncrement: true, primaryKey: true },
      action: { type: Sequelize.STRING(30), allowNull: false },
      tableName: { type: Sequelize.STRING(100), allowNull: false },
      modelName: { type: Sequelize.STRING(100), allowNull: true },
      primaryKey: { type: Sequelize.JSONB, allowNull: true },
      before: { type: Sequelize.JSONB, allowNull: true },
      after: { type: Sequelize.JSONB, allowNull: true },
      note: { type: Sequelize.TEXT, allowNull: true },
      requestId: { type: Sequelize.STRING(36), allowNull: true },
      userId: { type: Sequelize.STRING(15), allowNull: true },
      username: { type: Sequelize.STRING(100), allowNull: true },
      actorType: { type: Sequelize.STRING(20), allowNull: false, defaultValue: "user" },
      method: { type: Sequelize.STRING(10), allowNull: true },
      url: { type: Sequelize.STRING(500), allowNull: true },
      ip: { type: Sequelize.STRING(45), allowNull: true },
      changedAt: { type: Sequelize.DATE, allowNull: false },
      createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn("NOW") },
    });

    await queryInterface.addIndex("dataChangeLogs", ["tableName", "changedAt"], { name: "dataChangeLogs_table_changedAt" });
    await queryInterface.addIndex("dataChangeLogs", ["requestId"], { name: "dataChangeLogs_requestId" });
    await queryInterface.addIndex("dataChangeLogs", ["userId", "changedAt"], { name: "dataChangeLogs_userId_changedAt" });
    await queryInterface.addIndex("dataChangeLogs", ["primaryKey"], { name: "dataChangeLogs_primaryKey", using: "gin" });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("dataChangeLogs").catch(() => {});
  },
};
