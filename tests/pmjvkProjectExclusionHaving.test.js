"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildPmjvkProjectExclusionHaving,
} = require("../services/dashboard/filterUtils");

const conditionSql = (filters) =>
  buildPmjvkProjectExclusionHaving(filters).val;

test("PMJVK mode skips legacy PQ project-type exclusions", () => {
  for (const filters of [{ isMsdp: false }, { isMsdp: "false" }, {}]) {
    const sql = conditionSql(filters);

    assert.match(sql, /projectName/);
    assert.doesNotMatch(sql, /IAY|AWC|HandPump|Drinking Water|Sanitation Projects/);
    assert.doesNotMatch(sql, /SMART Classroom|Non Civil works/);
  }
});

test("MSDP and all-years modes retain legacy PQ project-type exclusions", () => {
  for (const filters of [{ isMsdp: true }, { isMsdp: "all" }]) {
    const sql = conditionSql(filters);

    assert.match(sql, /IAY/);
    assert.match(sql, /HandPump/);
    assert.match(sql, /Sanitation Projects/);
    assert.match(sql, /SMART Classroom/);
    assert.match(sql, /Non Civil works/);
  }
});

test("organization-specific geotagged breakdown keeps its existing exclusions bypass", () => {
  const sql = conditionSql({ isMsdp: true, organization: "state" });

  assert.match(sql, /projectName/);
  assert.doesNotMatch(sql, /IAY|AWC|HandPump|Drinking Water|Sanitation Projects/);
});
