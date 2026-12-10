"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  shouldExcludePmjvkUnitProject,
} = require("../services/dashboard/statusCounts");

test("paginated PMJVK unit list includes drinking water, handpump, and sanitation projects", () => {
  for (const projectType of ["Drinking Water", "HandPump", "Sanitation Projects"]) {
    assert.equal(
      shouldExcludePmjvkUnitProject({ pqProjectTypeName: projectType }),
      false
    );
  }
});

test("IAY and Cybergram project exclusions remain unchanged", () => {
  assert.equal(shouldExcludePmjvkUnitProject({ msdpItemsName: "IAY" }), true);
  assert.equal(shouldExcludePmjvkUnitProject({ refSubItemsName: "IAY" }), true);
  assert.equal(
    shouldExcludePmjvkUnitProject({ refSubItemsName: "CYBERGRAM" }),
    true
  );
  assert.equal(shouldExcludePmjvkUnitProject({ pqProjectTypeName: "Education" }), false);
});
