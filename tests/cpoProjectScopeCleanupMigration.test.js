"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    findNullPhoneDuplicate,
} = require("../migrations/20261214172000-correct-cpo-project-scope-and-duplicate-account");

test("CPO cleanup migration identifies the null-phone duplicate in the same district", () => {
    const accounts = [
        {
            Id: "duplicate",
            stateId: "state-1",
            districtId: "district-1",
            phoneNumber: null,
        },
        {
            Id: "keeper",
            stateId: "state-1",
            districtId: "district-1",
            phoneNumber: "encrypted-mobile",
        },
    ];

    assert.equal(findNullPhoneDuplicate(accounts).Id, "duplicate");
    assert.equal(findNullPhoneDuplicate([accounts[1]]), null);
});

test("CPO cleanup migration rejects ambiguous duplicate accounts", () => {
    assert.throws(
        () =>
            findNullPhoneDuplicate([
                { Id: "one", phoneNumber: null, stateId: "s", districtId: "d" },
                { Id: "two", phoneNumber: null, stateId: "s", districtId: "d" },
            ]),
        /one null-phone duplicate/
    );
    assert.throws(
        () =>
            findNullPhoneDuplicate([
                { Id: "one", phoneNumber: null, stateId: "s", districtId: "d" },
                { Id: "two", phoneNumber: "encrypted", stateId: "other", districtId: "d" },
            ]),
        /same district/
    );
});
