"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    buildAssignmentsForUserPlans,
    compareAssignmentSets,
    districtCandidates,
    getObsoleteAssignments,
    normalizePhone,
    parseMobile,
} = require("../scripts/syncCpoClientWorkbook");

test("CPO workbook mobile parsing leaves the approved Adilabad invalid value blank", () => {
    assert.equal(parseMobile("1", "Adilabad", 120), null);
});

test("CPO workbook mobile parsing rejects other invalid numbers", () => {
    assert.throws(
        () => parseMobile("123", "Tenkasi", 111),
        /Invalid mobile number in workbook row 111/
    );
});

test("CPO workbook mobile parsing normalizes a country-prefixed number", () => {
    assert.equal(normalizePhone("+91 9876543210"), "9876543210");
    assert.equal(parseMobile("+91 9876543210", "Tenkasi", 112), "9876543210");
});

test("CPO workbook district aliases retain the approved database mapping", () => {
    assert.deepEqual(districtCandidates("Chhatrapati Sambhaji Nagar"), [
        "CHHATRAPATISAMBHAJINAGAR",
        "AURANGABAD",
    ]);
});

test("CPO workbook pruning keeps only planned user-project pairs", () => {
    const obsolete = { Id: "old-assignment", userId: "user-1", projectId: "old-project" };
    const retained = { Id: "current-assignment", userId: "user-1", projectId: "current-project" };

    assert.deepEqual(
        getObsoleteAssignments([obsolete, retained], [
            { userId: "user-1", projectId: "current-project" },
        ]),
        [obsolete]
    );
});

test("shared-mobile CPO accounts each receive the full cross-district project set", () => {
    assert.deepEqual(
        buildAssignmentsForUserPlans([
            {
                projectIds: ["project-1", "project-2"],
                userPlans: [{ user: { Id: "user-1" } }, { user: { Id: "user-2" } }],
            },
        ]),
        [
            { userId: "user-1", projectId: "project-1" },
            { userId: "user-1", projectId: "project-2" },
            { userId: "user-2", projectId: "project-1" },
            { userId: "user-2", projectId: "project-2" },
        ]
    );
});

test("CPO assignment verification detects missing and unexpected user-project pairs", () => {
    assert.deepEqual(
        compareAssignmentSets(
            [
                { userId: "user-1", projectId: "project-1" },
                { userId: "user-1", projectId: "project-2" },
                { userId: "user-2", projectId: "project-3" },
            ],
            [
                { userId: "user-1", projectId: "project-1", status: "ASSIGNED", isActive: true },
                { userId: "user-1", projectId: "project-old", status: "ASSIGNED", isActive: true },
                { userId: "user-2", projectId: "project-3", status: "ASSIGNED", isActive: true },
            ],
            ["user-1", "user-2"]
        ),
        {
            plannedRows: 3,
            currentRows: 3,
            missingRows: 1,
            unexpectedRows: 1,
            usersWithExactScopes: 1,
            usersWithScopeMismatches: 1,
        }
    );
});
