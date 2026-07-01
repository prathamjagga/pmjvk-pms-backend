require("dotenv").config();

const db = require("../models");
const { decryptStringWithPrivateKey } = require("../utils/crypto");
const fs = require("fs");
const path = require("path");

const isEncryptedJwe = (value) =>
    typeof value === "string" && value.startsWith("eyJ");

const decryptIfEncrypted = async (value) => {
    if (!value || !isEncryptedJwe(value)) {
        return value;
    }

    try {
        return await decryptStringWithPrivateKey(
            String(value),
            process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
    } catch (error) {
        console.error("Decryption failed for value:", value.substring(0, 50) + "...");
        return value; // Return encrypted value if decryption fails
    }
};

const run = async () => {
    try {
        if (!process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY) {
            console.error("ERROR: LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY not found in environment variables");
            console.error("Please set the LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY in your .env file");
            process.exitCode = 1;
            await db.sequelize.close();
            return;
        }

        console.log("Fetching all users from database...");
        const users = await db.users.findAll({
            include: [
                { model: db.roles, as: "role", attributes: ["Id", "name"] },
                { model: db.states, as: "state", attributes: ["Id", "name"] },
                { model: db.districts, as: "district", attributes: ["Id", "name"] },
                { model: db.blocks, as: "block", attributes: ["Id", "name"] }
            ],
            order: [["createdAt", "DESC"]]
        });

        console.log(`Found ${users.length} users. Decrypting sensitive fields...\n`);

        const decryptedUsers = [];

        for (const user of users) {
            const decryptedUser = {
                Id: user.Id,
                firstName: await decryptIfEncrypted(user.firstName),
                lastName: await decryptIfEncrypted(user.lastName),
                name: await decryptIfEncrypted(user.name),
                username: await decryptIfEncrypted(user.username),
                email: await decryptIfEncrypted(user.email),
                phoneNumber: await decryptIfEncrypted(user.phoneNumber),
                legacyId: user.legacyId,
                alternateEmailId: await decryptIfEncrypted(user.alternateEmailId),
                designation: await decryptIfEncrypted(user.designation),
                nodelOfficerName: await decryptIfEncrypted(user.nodelOfficerName),
                gender: user.gender,
                userType: user.userType,
                userRights: user.userRights,
                status: user.status,
                central: user.central,
                lastLogin: user.lastLogin,
                token: user.token ? user.token.substring(0, 20) + "..." : null, // Truncate for display
                passUpdatedCount: user.passUpdatedCount,
                numLoginFailDateTime: user.numLoginFailDateTime,
                isFirst: user.isFirst,
                passwordHash: user.passwordHash ? user.passwordHash.substring(0, 20) + "..." : null, // Truncate for display
                role: user.role ? { Id: user.role.Id, name: await decryptIfEncrypted(user.role.name) } : null,
                state: user.state ? { Id: user.state.Id, name: await decryptIfEncrypted(user.state.name) } : null,
                district: user.district ? { Id: user.district.Id, name: await decryptIfEncrypted(user.district.name) } : null,
                block: user.block ? { Id: user.block.Id, name: await decryptIfEncrypted(user.block.name) } : null,
                profilePath: user.profilePath,
                isActive: user.isActive,
                createdAt: user.createdAt,
                updatedAt: user.updatedAt,
            };

            decryptedUsers.push(decryptedUser);
        }

        // Display results
        console.log("=".repeat(150));
        console.log("ALL USERS (DECRYPTED)");
        console.log("=".repeat(150));
        console.table(decryptedUsers);
        console.log("\n" + "=".repeat(150));

        // Save to file
        const outputPath = path.join(__dirname, "../decrypted_users_export.json");
        fs.writeFileSync(outputPath, JSON.stringify(decryptedUsers, null, 2));
        console.log(`\nData exported to: ${outputPath}`);

        // CSV Export
        const csvPath = path.join(__dirname, "../decrypted_users_export.csv");
        const csvContent = convertToCSV(decryptedUsers);
        fs.writeFileSync(csvPath, csvContent);
        console.log(`CSV exported to: ${csvPath}`);

        console.log(`\nTotal users retrieved: ${decryptedUsers.length}`);
        console.log(`Active users: ${decryptedUsers.filter(u => u.isActive).length}`);
        console.log(`Inactive users: ${decryptedUsers.filter(u => !u.isActive).length}`);

    } catch (error) {
        console.error("Failed to retrieve and decrypt users:", error);
        process.exitCode = 1;
    } finally {
        await db.sequelize.close();
    }
};

function convertToCSV(data) {
    if (!data || data.length === 0) return "";

    // Get all unique keys from all objects
    const keys = new Set();
    data.forEach(obj => {
        Object.keys(obj).forEach(key => {
            if (typeof obj[key] !== 'object') {
                keys.add(key);
            }
        });
    });

    const headers = Array.from(keys);

    // Create CSV header
    let csv = headers.map(escapeCSV).join(",") + "\n";

    // Add rows
    data.forEach(row => {
        const values = headers.map(header => {
            let value = row[header];
            if (typeof value === 'object') {
                value = JSON.stringify(value);
            }
            return escapeCSV(String(value || ""));
        });
        csv += values.join(",") + "\n";
    });

    return csv;
}

function escapeCSV(value) {
    if (value.includes(",") || value.includes('"') || value.includes("\n")) {
        return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
}

run();
