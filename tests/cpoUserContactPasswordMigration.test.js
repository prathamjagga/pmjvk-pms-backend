"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    planKeshavDuplicateCleanup,
    resolveContactLocation,
    findConflictingTargetPhones,
    serializePasswordHistory,
    PASSWORD_HISTORY_UPDATE_SQL,
    validateEmbeddedData,
} = require("../migrations/20261216110000-sync-cpo-user-contact-profiles-and-passwords");

test("CPO profile migration contains a complete row for each district", () => {
    assert.deepEqual(validateEmbeddedData(), {
        contactCount: 82,
        uniquePhoneCount: 81,
    });
});

test("Keshav cleanup keeps the district account with a phone and soft-deactivates duplicates", () => {
    const result = planKeshavDuplicateCleanup(
        [
            {
                Id: "duplicate",
                name: "Keshav Kumar",
                stateId: "state-1",
                districtId: "district-1",
                phoneNumber: null,
                isActive: true,
            },
            {
                Id: "keeper",
                name: "Keshav Kumar",
                stateId: "state-1",
                districtId: "district-1",
                phoneNumber: "encrypted-phone",
                isActive: true,
            },
        ],
        {
            state: { Id: "state-1" },
            district: { Id: "district-1" },
        }
    );

    assert.equal(result.keeperId, "keeper");
    assert.deepEqual(result.duplicateIds, ["duplicate"]);
});

test("Keshav cleanup prefers the active account before using phone presence", () => {
    const result = planKeshavDuplicateCleanup(
        [
            {
                Id: "inactive",
                name: "Keshav Kumar",
                stateId: "state-1",
                districtId: "district-1",
                phoneNumber: "encrypted-phone",
                isActive: false,
            },
            {
                Id: "active",
                name: "Keshav Kumar",
                stateId: "state-1",
                districtId: "district-1",
                phoneNumber: null,
                isActive: true,
            },
        ],
        {
            state: { Id: "state-1" },
            district: { Id: "district-1" },
        }
    );

    assert.equal(result.keeperId, "active");
    assert.deepEqual(result.duplicateIds, ["inactive"]);
});

test("Keshav cleanup prefers the workbook-marked account over an unmarked duplicate", () => {
    const result = planKeshavDuplicateCleanup(
        [
            {
                Id: "unmarked",
                name: "Keshav Kumar",
                stateId: "state-1",
                districtId: "district-1",
                phoneNumber: "encrypted-phone",
                nodelOfficerName: null,
            },
            {
                Id: "marked",
                name: "Keshav Kumar",
                stateId: "state-1",
                districtId: "district-1",
                phoneNumber: null,
                nodelOfficerName: "CPO Appointment Order 09.12.2026",
            },
        ],
        {
            state: { Id: "state-1" },
            district: { Id: "district-1" },
        }
    );

    assert.equal(result.keeperId, "marked");
    assert.deepEqual(result.duplicateIds, ["unmarked"]);
});

test("Keshav cleanup rejects ambiguous keepers instead of choosing arbitrarily", () => {
    assert.throws(
        () =>
            planKeshavDuplicateCleanup(
                [
                    {
                        Id: "one",
                        name: "Keshav Kumar",
                        stateId: "state-1",
                        districtId: "district-1",
                        phoneNumber: "encrypted-phone-1",
                    },
                    {
                        Id: "two",
                        name: "Keshav Kumar",
                        stateId: "state-1",
                        districtId: "district-1",
                        phoneNumber: "encrypted-phone-2",
                    },
                ],
                {
                    state: { Id: "state-1" },
                    district: { Id: "district-1" },
                }
            ),
        /exactly one account/
    );
});

test("CPO migration resolves the workbook district alias to the existing district", () => {
    const location = resolveContactLocation(
        ["MAHARASHTRA", "Chhatrapati Sambhaji Nagar (AURANGABAD)"],
        [{ Id: "state-1", name: "Maharashtra" }],
        [{ Id: "district-1", name: "Aurangabad", stateId: "state-1" }]
    );

    assert.equal(location.state.Id, "state-1");
    assert.equal(location.district.Id, "district-1");
});

test("CPO migration detects conflicting phone and username values without exposing them", async () => {
    const conflicts = await findConflictingTargetPhones(
        [
            { phoneNumber: "+91 1111111111", username: null },
            { phoneNumber: null, username: "2222222222" },
            { phoneNumber: "3333333333", username: "4444444444" },
        ],
        new Set(["1111111111", "2222222222"]),
        null
    );

    assert.deepEqual([...conflicts].sort(), ["1111111111", "2222222222"]);
});

test("CPO migration serializes password history and explicitly casts it to JSONB", async () => {
    const history = ["$2b$previous-hash", "$2b$older-hash"];
    assert.match(PASSWORD_HISTORY_UPDATE_SQL, /CAST\(:passwordHistory AS JSONB\)/);
    assert.deepEqual(
        JSON.parse(serializePasswordHistory(history)),
        history
    );
});
