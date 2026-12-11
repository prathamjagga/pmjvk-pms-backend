"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildPmjvkActiveUnitCondition,
  shouldExcludePmjvkToBeDroppedUnits,
} = require("../services/dashboard/statusCounts");

test("CPO unit details include active rows with a null isDeleted value", () => {
  const condition = buildPmjvkActiveUnitCondition(true);

  assert.match(condition.val, /"isDeleted" IS NULL/);
  assert.match(condition.val, /"isDeleted" = '0'/);
});

test("non-CPO unit detail deletion filter remains unchanged", () => {
  assert.deepEqual(buildPmjvkActiveUnitCondition(false), { isDeleted: 0 });
});

test("combined PMJVK results allow null deletion markers only for assigned CPO projects", () => {
  const condition = buildPmjvkActiveUnitCondition(false, ["cpo-project-1"]);

  assert.match(condition.val, /"isDeleted" = '0'/);
  assert.match(condition.val, /"isDeleted" IS NULL/);
  assert.match(condition.val, /"projectId" IN \('cpo-project-1'\)/);
});

test("CPO requests always exclude to-be-dropped units", () => {
  assert.equal(shouldExcludePmjvkToBeDroppedUnits({ isCPO: true }), true);
  assert.equal(shouldExcludePmjvkToBeDroppedUnits({ isCPO: false }), false);
  assert.equal(
    shouldExcludePmjvkToBeDroppedUnits({ excludeToBeDroppedUnits: true }),
    true
  );
});
