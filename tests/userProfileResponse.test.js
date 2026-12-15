"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
    encryptStringWithPublicKey,
    generatePublicPrivateKey,
} = require("../utils/crypto");

test("user profile responses decrypt alternate email and retain department fields", async () => {
    const modelsPath = require.resolve("../models");
    const originalModelsModule = require.cache[modelsPath];
    require.cache[modelsPath] = {
        id: modelsPath,
        filename: modelsPath,
        loaded: true,
        exports: { Sequelize: require("sequelize") },
    };
    const { decryptUserFieldsForResponse } = require("../services/userService");
    if (originalModelsModule) {
        require.cache[modelsPath] = originalModelsModule;
    } else {
        delete require.cache[modelsPath];
    }

    const previousPublicKey = process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
    const previousPrivateKey = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
    const keys = await generatePublicPrivateKey();

    try {
        process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY = keys.publicKey;
        process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY = keys.privateKey;
        const alternateEmailId = await encryptStringWithPublicKey(
            "alternate@example.gov",
            keys.publicKey
        );
        const result = await decryptUserFieldsForResponse({
            designation: "Director",
            department: "Department",
            alternateEmailId,
        });

        assert.equal(result.designation, "Director");
        assert.equal(result.department, "Department");
        assert.equal(result.alternateEmailId, "alternate@example.gov");
    } finally {
        if (previousPublicKey === undefined) {
            delete process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY;
        } else {
            process.env.LOGIN_CREDENTIALS_ENCRYPTION_PUBLIC_KEY = previousPublicKey;
        }
        if (previousPrivateKey === undefined) {
            delete process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
        } else {
            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY = previousPrivateKey;
        }
    }
});
