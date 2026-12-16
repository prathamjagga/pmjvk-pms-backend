"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  countUniqueProjectRecords,
  unitsApprovedForProject,
} = require("../services/dashboard/mainDashboard");

test("dashboard counts distinct project records independently of unit totals", () => {
  assert.equal(
    countUniqueProjectRecords([
      { Id: "project-1" },
      { Id: "project-1" },
      { Id: "project-2" },
      { Id: null },
    ]),
    2
  );
});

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
