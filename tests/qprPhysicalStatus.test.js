"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  QPR_PHYSICAL_STATUSES,
  getStatusTransitionError,
  isQprUnitUpdatable,
  getLegacyQprPhysicalStatus,
  getQprUnitStatusCounters,
} = require("../utils/qprPhysicalStatus");
const {
  getCumulativeProgress,
  toCumulativeProgress,
  toDashboardProgressCounts,
  getProgressUpdateError,
} = require("../utils/qprNonInfraProgress");

test("QPR physical statuses only move to a later status", () => {
  assert.equal(getStatusTransitionError("Not Started", "WIP"), null);
  assert.equal(getStatusTransitionError("Completed", "Functional"), null);
  assert.equal(getStatusTransitionError("Not Started", "Completed"), null);
  assert.match(getStatusTransitionError("Completed", "WIP"), /only move forward/);
  assert.match(getStatusTransitionError("Completed", "Completed"), /only move forward/);
  assert.match(getStatusTransitionError("Not Started", "Dropped"), /must be one of/);
  assert.deepEqual(QPR_PHYSICAL_STATUSES, [
    "Not Started",
    "WIP",
    "Completed",
    "Functional",
  ]);
});

test("dropped and to-be-dropped units cannot be updated", () => {
  assert.equal(isQprUnitUpdatable({ droppedUnit: 0, noOfUnitsTobedropped: 0 }), true);
  assert.equal(isQprUnitUpdatable({ droppedUnit: 1 }), false);
  assert.equal(isQprUnitUpdatable({ noOfUnitsTobedropped: 1 }), false);
});

test("legacy status counters initialize QPR units instead of defaulting completed units to Not Started", () => {
  assert.equal(getLegacyQprPhysicalStatus({ noOfUnitsCompleted: 48 }), "Completed");
  assert.equal(
    getLegacyQprPhysicalStatus({ noOfUnitsCompletedNotFunctional: 2 }),
    "Completed"
  );
  assert.equal(getLegacyQprPhysicalStatus({ noOfUnitsFunctional: 5 }), "Functional");
  assert.equal(
    getLegacyQprPhysicalStatus({ noOfUnitsWorkInProgress: 3 }),
    "WIP"
  );
  assert.equal(getLegacyQprPhysicalStatus({ noOfUnitsNotStarted: 1 }), "Not Started");
  assert.equal(getLegacyQprPhysicalStatus({}), "Not Started");
});

test("QPR status updates produce one exclusive legacy status counter", () => {
  assert.deepEqual(getQprUnitStatusCounters("WIP"), {
    noOfUnitsNotStarted: 0,
    noOfUnitsWorkInProgress: 1,
    noOfUnitsCompleted: 0,
    noOfUnitsCompletedNotFunctional: 0,
    noOfUnitsFunctional: 0,
  });
  assert.deepEqual(getQprUnitStatusCounters("Completed"), {
    noOfUnitsNotStarted: 0,
    noOfUnitsWorkInProgress: 0,
    noOfUnitsCompleted: 1,
    noOfUnitsCompletedNotFunctional: 0,
    noOfUnitsFunctional: 0,
  });
  assert.deepEqual(getQprUnitStatusCounters("Functional"), {
    noOfUnitsNotStarted: 0,
    noOfUnitsWorkInProgress: 0,
    noOfUnitsCompleted: 0,
    noOfUnitsCompletedNotFunctional: 0,
    noOfUnitsFunctional: 1,
  });
});

test("non-infra progress accepts status buckets and rejects backward or inconsistent updates", () => {
  const initial = getCumulativeProgress({
    "Not Started": 5,
    WIP: 5,
    Completed: 4,
    Functional: 4,
  });
  assert.deepEqual(initial, {
    notStarted: 5,
    workStarted: 13,
    completed: 8,
    functional: 4,
  });
  assert.deepEqual(
    toCumulativeProgress({
      notStarted: 4,
      workStarted: 5,
      completed: 5,
      functional: 4,
    }),
    {
      notStarted: 4,
      workStarted: 14,
      completed: 9,
      functional: 4,
    }
  );
  assert.deepEqual(
    toDashboardProgressCounts({
      notStarted: 0,
      workStarted: 72,
      completed: 72,
      functional: 1,
    }),
    {
      unitsCompleted: 72,
      functionalUnits: 1,
      wipUnits: 0,
      notStartedUnits: 0,
    }
  );
  assert.equal(
    getProgressUpdateError(initial, {
      notStarted: 4,
      workStarted: 5,
      completed: 5,
      functional: 4,
    }, 18),
    null
  );
  assert.equal(
    getProgressUpdateError(initial, {
      notStarted: 4,
      workStarted: 4,
      completed: 4,
      functional: 5,
    }, 18),
    "All status counts must add up to the updateable unit count (18); received 17"
  );
  assert.match(
    getProgressUpdateError(initial, {
      notStarted: 6,
      workStarted: 4,
      completed: 4,
      functional: 4,
    }, 18),
    /cannot increase/
  );
  assert.match(
    getProgressUpdateError(initial, {
      notStarted: 4,
      workStarted: 7,
      completed: 2,
      functional: 5,
    }, 18),
    /completed units cannot decrease/
  );
  assert.match(
    getProgressUpdateError(initial, {
      notStarted: 4,
      workStarted: 5,
      completed: 6,
      functional: 3,
    }, 18),
    /functional units cannot decrease/
  );
  assert.equal(
    getProgressUpdateError(
      getCumulativeProgress({
        "Not Started": 0,
        WIP: 0,
        Completed: 72,
        Functional: 0,
      }),
      {
        notStarted: 0,
        workStarted: 0,
        completed: 71,
        functional: 1,
      },
      72
    ),
    null
  );
});
