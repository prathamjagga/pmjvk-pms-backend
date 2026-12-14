"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getNonInfraLiveStatusCounts,
  getNonInfraCountsOnlyBuckets,
} = require("../services/projectService");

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

test("latest non-infra progress history overrides stale project-unit counters", () => {
  const units = Array.from({ length: 72 }, (_, index) => ({
    Id: `unit-${index}`,
    noOfUnitsCompleted: 1,
  }));

  assert.deepEqual(
    getNonInfraLiveStatusCounts(
      { infrastructureType: "non-infra", nUnits: 72 },
      units,
      {
        completed: 72,
        functional: 1,
        workStarted: 72,
        notStarted: 0,
      }
    ),
    { Completed: 71, Functional: 1, WIP: 0, NotStarted: 0 }
  );
});

test("non-infra detail buckets return counts without individual unit records", () => {
  const buckets = getNonInfraCountsOnlyBuckets({
    Completed: 71,
    Functional: 1,
    WIP: 0,
    NotStarted: 0,
  });

  assert.equal(buckets.Completed.count, 71);
  assert.equal(buckets.Functional.count, 1);
  assert.deepEqual(buckets.Completed.Units, []);
  assert.deepEqual(buckets.Functional.Units, []);
});
