"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildPmjvkActiveUnitCondition,
} = require("../services/dashboard/statusCounts");

test("CPO unit details include active rows with a null isDeleted value", () => {
  const condition = buildPmjvkActiveUnitCondition(true);

  assert.match(condition.val, /"isDeleted" IS NULL/);
  assert.match(condition.val, /"isDeleted" = '0'/);
});

test("non-CPO unit detail deletion filter remains unchanged", () => {
  assert.deepEqual(buildPmjvkActiveUnitCondition(false), { isDeleted: 0 });
});
