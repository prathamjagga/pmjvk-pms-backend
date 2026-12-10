"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { unitsApprovedForProject } = require("../services/dashboard/mainDashboard");

test("dashboard summary counts all active approved units, including untracked statuses", () => {
  assert.equal(
    unitsApprovedForProject({
      nUnits: 28035,
      droppedUnits: 0,
      unitsCompleted: 9963,
      wipUnits: 733,
      notStartedUnits: 40,
      tbdUnits: 60,
      functionalUnits: 5459,
    }),
    28035
  );
});

test("dashboard summary excludes dropped units from approved units", () => {
  assert.equal(
    unitsApprovedForProject({
      nUnits: 100,
      droppedUnits: 12,
    }),
    88
  );
});
