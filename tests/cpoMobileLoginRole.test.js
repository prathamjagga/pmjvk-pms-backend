"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { isRoleAllowedOnMobile } = require("../controllers/loginController");

test("CPO users are allowed to use the existing mobile OTP login", () => {
    assert.equal(isRoleAllowedOnMobile({ role: { name: "CPO" } }), true);
    assert.equal(isRoleAllowedOnMobile({ role: { label: "CPO" } }), true);
});

test("mobile login role restrictions remain in place for other roles", () => {
    assert.equal(isRoleAllowedOnMobile({ role: { name: "Admin" } }), false);
    assert.equal(isRoleAllowedOnMobile({ role: null }), false);
});
