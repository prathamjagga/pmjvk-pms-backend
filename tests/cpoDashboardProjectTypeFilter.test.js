"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  shouldExcludePmjvkUnitProjectType,
} = require("../services/dashboard/statusCounts");

test("CPO unit details include drinking water, handpump, and sanitation projects", () => {
  for (const projectType of ["Drinking Water", "HandPump", "Sanitation Projects"]) {
    assert.equal(shouldExcludePmjvkUnitProjectType(projectType, true), false);
    assert.equal(shouldExcludePmjvkUnitProjectType(projectType, false), true);
  }
});

test("unit-detail project-type exclusion leaves other project types unchanged", () => {
  assert.equal(shouldExcludePmjvkUnitProjectType("Education", true), false);
  assert.equal(shouldExcludePmjvkUnitProjectType("Education", false), false);
});
