"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    districtCandidates,
    filterConflictingMobileTargets,
} = require("../migrations/20261211170000-sync-cpo-user-mobile-numbers");

test("CPO migration resolves parenthetical district aliases", () => {
    const candidates = districtCandidates(
        "Chhatrapati Sambhaji Nagar (AURANGABAD)"
    );

    assert.equal(candidates.has("CHHATRAPATISAMBHAJINAGAR"), true);
    assert.equal(candidates.has("AURANGABAD"), true);
});

test("CPO migration skips every mapped account sharing a phone with another active user", () => {
    const targets = [
        { user: { Id: "cpo-1" }, phoneNumber: "1111111111" },
        { user: { Id: "cpo-2" }, phoneNumber: "1111111111" },
        { user: { Id: "cpo-3" }, phoneNumber: "2222222222" },
    ];
    const { safeTargets, skippedCount } = filterConflictingMobileTargets(
        targets,
        new Set(["1111111111"])
    );

    assert.deepEqual(
        safeTargets.map((target) => target.user.Id),
        ["cpo-3"]
    );
    assert.equal(skippedCount, 2);
});
