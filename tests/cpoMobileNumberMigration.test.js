"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    districtCandidates,
} = require("../migrations/20261211170000-sync-cpo-user-mobile-numbers");

test("CPO migration resolves parenthetical district aliases", () => {
    const candidates = districtCandidates(
        "Chhatrapati Sambhaji Nagar (AURANGABAD)"
    );

    assert.equal(candidates.has("CHHATRAPATISAMBHAJINAGAR"), true);
    assert.equal(candidates.has("AURANGABAD"), true);
});
