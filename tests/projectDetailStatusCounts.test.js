"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getNonInfraLiveStatusCounts } = require("../services/projectService");

test("non-infra project details separate functional units from completed units", () => {
  const units = Array.from({ length: 72 }, (_, index) => ({
    Id: `unit-${index}`,
    noOfUnitsCompleted: index === 0 ? 0 : 1,
    noOfUnitsFunctional: index === 0 ? 1 : 0,
    noOfUnitsWorkInProgress: 0,
    noOfUnitsNotStarted: 0,
  }));

  assert.deepEqual(
    getNonInfraLiveStatusCounts(
      { infrastructureType: "non-infra", nUnits: 72 },
      units
    ),
    { Completed: 71, Functional: 1, WIP: 0, NotStarted: 0 }
  );
});
