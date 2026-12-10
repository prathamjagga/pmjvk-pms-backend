"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getProjectPhysicalStatus } = require("../utils/projectPhysicalStatus");

test("all effective functional units produce Functional project status", () => {
  assert.equal(
    getProjectPhysicalStatus({
      totalUnits: 4,
      totalEffectiveUnits: 4,
      totalFunctionalUnits: 4,
      totalCompletedUnits: 4,
      totalWipUnits: 0,
    }),
    "Functional"
  );
});

test("partly functional completed projects remain Completed", () => {
  assert.equal(
    getProjectPhysicalStatus({
      totalUnits: 4,
      totalEffectiveUnits: 4,
      totalFunctionalUnits: 2,
      totalCompletedUnits: 4,
      totalWipUnits: 0,
    }),
    "Completed"
  );
});

test("project status retains dropped and in-progress precedence", () => {
  assert.equal(
    getProjectPhysicalStatus({
      totalUnits: 4,
      totalEffectiveUnits: 0,
      totalFunctionalUnits: 0,
      totalCompletedUnits: 0,
      totalWipUnits: 0,
    }),
    "Dropped"
  );
  assert.equal(
    getProjectPhysicalStatus({
      totalUnits: 4,
      totalEffectiveUnits: 4,
      totalFunctionalUnits: 1,
      totalCompletedUnits: 1,
      totalWipUnits: 2,
    }),
    "Work In Progress"
  );
});
