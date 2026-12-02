"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const migration = require("../migrations/20261202134500-fix-uc-history-certificate-id-type");

test("UC history migration changes certificate_id to a 15-character string", async () => {
  const changes = [];
  const queryInterface = {
    describeTable: async () => ({
      certificate_id: { type: "INTEGER", allowNull: true },
    }),
    changeColumn: async (...args) => changes.push(args),
  };
  const Sequelize = {
    STRING: (length) => ({ type: "STRING", length }),
  };

  await migration.up(queryInterface, Sequelize);

  assert.deepEqual(changes, [[
    "project_uc_reconciliation_history",
    "certificate_id",
    { type: { type: "STRING", length: 15 }, allowNull: true },
  ]]);
});
