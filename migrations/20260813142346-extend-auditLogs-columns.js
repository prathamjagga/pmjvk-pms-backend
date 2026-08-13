"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableDesc = await queryInterface.describeTable("auditLogs");

    const addIfMissing = async (col, def) => {
      if (!tableDesc[col]) await queryInterface.addColumn("auditLogs", col, def);
    };

    await addIfMissing("username",    { type: Sequelize.STRING(100), allowNull: true });
    await addIfMissing("method",      { type: Sequelize.STRING(10),  allowNull: true });
    await addIfMissing("url",         { type: Sequelize.STRING(500), allowNull: true });
    await addIfMissing("statusCode",  { type: Sequelize.SMALLINT,    allowNull: true });
    await addIfMissing("module",      { type: Sequelize.STRING(100), allowNull: true });
    await addIfMissing("userAgent",   { type: Sequelize.TEXT,        allowNull: true });
    await addIfMissing("referrer",    { type: Sequelize.STRING(500), allowNull: true });
  },

  async down(queryInterface) {
    for (const col of ["username", "method", "url", "statusCode", "module", "userAgent", "referrer"]) {
      await queryInterface.removeColumn("auditLogs", col);
    }
  },
};
