"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    districtCandidates,
    districtKey,
    validateEmbeddedData,
} = require("../migrations/20261214130000-sync-final-cpo-contacts-and-projects");

test("final CPO migration embeds all client officers and projects with unique contacts", () => {
    assert.deepEqual(validateEmbeddedData(), {
        contactCount: 82,
        projectCount: 175,
        uniquePhoneCount: 81,
    });
});

test("final CPO migration normalizes the client district alias to the project district key", () => {
    const candidates = districtCandidates(
        "Chhatrapati Sambhaji Nagar (AURANGABAD)"
    );
    assert.equal(candidates.has("CHHATRAPATISAMBHAJINAGAR"), true);
    assert.equal(candidates.has("AURANGABAD"), true);
    assert.equal(
        districtKey("MAHARASHTRA", "Chhatrapati Sambhaji Nagar (AURANGABAD)"),
        districtKey("MAHARASHTRA", "CHHATRAPATI SAMBHAJI NAGAR")
    );
});
