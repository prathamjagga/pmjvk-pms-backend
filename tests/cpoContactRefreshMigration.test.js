"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    CONTACTS,
} = require("../migrations/20261216110000-sync-cpo-user-contact-profiles-and-passwords");
const {
    buildContactTargets,
    buildProfileUpdates,
} = require("../migrations/20261216130000-refresh-cpo-user-contact-profiles");
const {
    generatePublicPrivateKey,
    decryptStringWithPrivateKey,
} = require("../utils/crypto");

const normalize = (value) =>
    String(value || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");

test("CPO contact refresh maps the latest Uttara Kannada contact to its existing district account", () => {
    const statesByName = new Map();
    const states = [];
    const districts = [];
    const users = [];

    CONTACTS.forEach((contact, index) => {
        const [stateName, districtName] = contact;
        const stateKey = normalize(stateName);
        let state = statesByName.get(stateKey);
        if (!state) {
            state = { Id: `state-${statesByName.size + 1}`, name: stateName };
            statesByName.set(stateKey, state);
            states.push(state);
        }

        const district = {
            Id: `district-${index + 1}`,
            name: districtName,
            stateId: state.Id,
        };
        districts.push(district);
        users.push({
            Id: `cpo-${index + 1}`,
            stateId: state.Id,
            districtId: district.Id,
            nodelOfficerName: "CPO Appointment Order 09.12.2026",
            isActive: true,
        });
    });
    const uttaraKannadaDistrict = districts.find(
        (district) => normalize(district.name) === "UTTARAKANNADA"
    );
    users.push({
        Id: "legacy-uttara-kannada",
        stateId: uttaraKannadaDistrict.stateId,
        districtId: uttaraKannadaDistrict.Id,
        nodelOfficerName: null,
        isActive: true,
    });

    const targets = buildContactTargets(CONTACTS, states, districts, users);
    const districtTargets = targets.filter(
        ({ contact }) =>
            normalize(contact[0]) === "KARNATAKA" &&
            normalize(contact[1]) === "UTTARAKANNADA"
    );
    const target = districtTargets.find(({ canonical }) => canonical);

    assert.ok(target);
    assert.deepEqual(target.contact, [
        "KARNATAKA",
        "UTTARA KANNADA",
        "K M Praphullachandra Sharma",
        "Joint Secretary",
        "Higher Education",
        "9717024206",
        "jsic.edu@gov.in",
    ]);
    assert.equal(target.user.Id, "cpo-20");
    assert.equal(districtTargets.length, 2);
    assert.equal(
        districtTargets.find(({ canonical }) => !canonical).user.Id,
        "legacy-uttara-kannada"
    );
});

test("CPO contact refresh updates profile fields but preserves conflicting login numbers", async () => {
    const keys = await generatePublicPrivateKey();
    const contact = CONTACTS.find(
        (row) => row[1] === "UTTARA KANNADA"
    );
    const location = {
        state: { Id: "state-1" },
        district: { Id: "district-1" },
    };
    const result = await buildProfileUpdates({
        contact,
        location,
        user: {
            phoneNumber: "existing-phone",
            username: "existing-username",
            tokenVersion: 4,
        },
        phoneConflict: true,
        publicKey: keys.publicKey,
        privateKey: keys.privateKey,
    });

    assert.equal(result.values.name, "K M Praphullachandra Sharma");
    assert.equal(result.values.designation, "Joint Secretary");
    assert.equal(result.values.department, "Higher Education");
    assert.equal(
        await decryptStringWithPrivateKey(result.values.email, keys.privateKey),
        "jsic.edu@gov.in"
    );
    assert.equal(Object.hasOwn(result.values, "phoneNumber"), false);
    assert.equal(Object.hasOwn(result.values, "username"), false);
    assert.equal(result.skippedPhoneUpdate, true);
    assert.equal(result.phoneChanged, false);
});
