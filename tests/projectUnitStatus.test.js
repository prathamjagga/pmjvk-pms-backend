"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getProjectUnitCounterStatus } = require("../utils/projectUnitStatus");
const { getStatusAndScale } = require("../services/dashboard/baseStats");

test("functional counter is distinct from completed and wins conflicting counters", () => {
  assert.equal(
    getProjectUnitCounterStatus({
      noOfUnitsFunctional: 1,
      noOfUnitsCompleted: 0,
      noOfUnitsCompletedNotFunctional: 0,
    }),
    "Functional"
  );
  assert.equal(
    getProjectUnitCounterStatus({
      noOfUnitsFunctional: 1,
      noOfUnitsCompleted: 1,
    }),
    "Functional"
  );
});

test("completed counts exclude functional units but include completed-not-functional units", () => {
  assert.equal(
    getProjectUnitCounterStatus({
      noOfUnitsFunctional: 0,
      noOfUnitsCompleted: 1,
    }),
    "Completed"
  );
  assert.equal(
    getProjectUnitCounterStatus({
      noOfUnitsFunctional: 0,
      noOfUnitsCompletedNotFunctional: 1,
    }),
    "Completed"
  );
});

test("dashboard Completed includes Functional units; Functional is its own count too", () => {
  // unitsCompleted = Completed + CompletedNotFunctional + Functional (71 + 1)
  const project = {
    nUnits: 72,
    unitsCompleted: 72,
    functionalUnits: 1,
    droppedUnits: 0,
    wipUnits: 0,
    notStartedUnits: 0,
    tbdUnits: 0,
  };

  assert.equal(getStatusAndScale(project, "Completed").statusUnits, 72);
  assert.equal(getStatusAndScale(project, "Functional").statusUnits, 1);
});
