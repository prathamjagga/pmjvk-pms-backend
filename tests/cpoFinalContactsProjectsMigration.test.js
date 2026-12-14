"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    districtCandidates,
    districtKey,
    EXCLUDED_PROJECT_IDS,
    filterConflictingMobileContacts,
    shouldExcludeProjectFromCpoAssignments,
    projectMatchesDistrict,
    validateEmbeddedData,
} = require("../migrations/20261214130000-sync-final-cpo-contacts-and-projects");

test("final CPO migration embeds all client officers and projects with unique contacts", () => {
    assert.deepEqual(validateEmbeddedData(), {
        contactCount: 82,
        projectCount: 175,
        uniquePhoneCount: 81,
    });
});

test("final CPO migration explicitly excludes the non-PMJVK client project", () => {
    assert.deepEqual([...EXCLUDED_PROJECT_IDS], ["JHOT20170271"]);
});

test("final CPO migration excludes any client project not marked PMJVK without changing its status", () => {
    assert.equal(shouldExcludeProjectFromCpoAssignments("JHHL20180090", 0), true);
    assert.equal(shouldExcludeProjectFromCpoAssignments("JHHL20180090", null), true);
    assert.equal(shouldExcludeProjectFromCpoAssignments("JHDW20200302", 1), false);
    assert.equal(shouldExcludeProjectFromCpoAssignments("JHOT20170271", 1), true);
});

test("final CPO migration excludes project mappings that point to another district", () => {
    const location = {
        state: { Id: 1 },
        district: { Id: 10 },
    };

    assert.equal(projectMatchesDistrict({ stateId: 1, districtId: 10 }, location), true);
    assert.equal(projectMatchesDistrict({ stateId: 1, districtId: 11 }, location), false);
    assert.equal(projectMatchesDistrict({ stateId: 2, districtId: 10 }, location), false);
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

test("final CPO migration clears only conflicting mobile credentials and continues account sync", () => {
    const contacts = [
        ["STATE A", "DISTRICT A", "Officer A", "Director", "1111111111", "a@example.gov"],
        ["STATE B", "DISTRICT B", "Officer B", "Director", "2222222222", "b@example.gov"],
    ];
    const { safeContacts, skippedCount } = filterConflictingMobileContacts(
        contacts,
        new Set(["1111111111"])
    );

    assert.equal(skippedCount, 1);
    assert.equal(safeContacts[0][4], null);
    assert.equal(safeContacts[0][5], "a@example.gov");
    assert.equal(safeContacts[1][4], "2222222222");
});

test("final CPO migration excludes the known active-user mobile from CPO credentials", () => {
    const contact = [
        "TAMIL NADU",
        "TENKASI",
        "Officer",
        "Deputy Secretary",
        "9498950555",
        "officer@example.gov",
    ];
    const { safeContacts, skippedCount } = filterConflictingMobileContacts([contact]);

    assert.equal(skippedCount, 1);
    assert.equal(safeContacts[0][4], null);
});
