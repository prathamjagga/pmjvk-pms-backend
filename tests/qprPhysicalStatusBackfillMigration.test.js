"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const migration = require("../migrations/20261209120000-backfill-qpr-physical-status-counters");

test("QPR physical-status backfill applies latest Infra MSDP history to active unit counters", async () => {
  const statements = [];
  let committed = false;
  const transaction = {
    commit: async () => {
      committed = true;
    },
    rollback: async () => {},
  };
  const queryInterface = {
    sequelize: {
      transaction: async () => transaction,
      query: async (sql, options) => {
        statements.push({ sql, options });
      },
    },
  };

  await migration.up(queryInterface);

  assert.equal(committed, true);
  assert.equal(statements.length, 1);
  assert.equal(statements[0].options.transaction, transaction);
  assert.match(statements[0].sql, /DISTINCT ON \(history\."unitId"\)/);
  assert.match(statements[0].sql, /LOWER\(COALESCE\(project\."infrastructureType", ''\)\) = 'infra'/);
  assert.match(statements[0].sql, /"noOfUnitsFunctional" = mapped\.functional/);
  assert.match(statements[0].sql, /history\."changedAt" DESC, history\."Id" DESC/);
  assert.match(statements[0].sql, /COALESCE\(unit\."droppedUnit", 0\) <= 0/);
});
