const jwt = require("jsonwebtoken");
const db = require("../models");
const { decryptStringWithPrivateKey } = require("../utils/crypto");

async function decryptFieldIfNeeded(value) {
  if (!value || typeof value !== "string" || !value.startsWith("eyJ")) {
    return value ?? null;
  }
  try {
    return await decryptStringWithPrivateKey(value, process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY);
  } catch {
    return value;
  }
}

async function generateTokenForRole(roleLabel) {
  const userRows = await db.users.findAll({
    include: [{ model: db.roles, as: "role", where: { label: roleLabel } }]
  });
  if (userRows.length === 0) {
    console.warn(`No user found with role label: ${roleLabel}`);
    return null;
  }
  const user = userRows[0];
  const decryptedPhone = await decryptFieldIfNeeded(user.phoneNumber);
  const token = jwt.sign(
    { userId: user.Id, phoneNumber: decryptedPhone },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );
  return token;
}

async function testPermissions() {
  console.log("=== STARTING QPR ROUTE PERMISSIONS TEST ===");

  // Find standard tokens for SA, Ministry Agency, and IA (no permissions)
  const saToken = await generateTokenForRole("SA"); // State Agency
  const maToken = await generateTokenForRole("Ministry Agency"); // Ministry Agency
  const iaToken = await generateTokenForRole("IA"); // Implementing Agency

  if (!saToken || !maToken || !iaToken) {
    console.error("Failed to generate test tokens for all roles.");
    process.exit(1);
  }

  const checkEndpoint = async (url, token, roleLabel) => {
    const res = await fetch(url, {
      headers: {
        "Authorization": `Bearer ${token}`
      }
    });
    const status = res.status;
    const body = await res.json();
    console.log(`[${roleLabel}] -> HTTP ${status} (Response: ${JSON.stringify(body)})`);
    return { status, body };
  };

  const checkPostEndpoint = async (url, token, roleLabel, payload) => {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });
    const status = res.status;
    const body = await res.json();
    console.log(`[${roleLabel}] -> HTTP ${status} (Response: ${JSON.stringify(body)})`);
    return { status, body };
  };

  const qprUnitsUrl = "http://localhost:3002/api/v1/fms/qpr/units?limit=1";
  const qprApproveUrl = "http://localhost:3002/api/v1/fms/qpr/approve-drop";

  console.log("\n--- Testing GET /units ---");
  console.log("State Agency (Should succeed - 200 or 400 validation):");
  await checkEndpoint(qprUnitsUrl, saToken, "SA");

  console.log("\nMinistry Agency (Should succeed - 200 or 400 validation):");
  await checkEndpoint(qprUnitsUrl, maToken, "Ministry Agency");

  console.log("\nImplementing Agency (Should be blocked - 403):");
  await checkEndpoint(qprUnitsUrl, iaToken, "IA");

  console.log("\n--- Testing POST /approve-drop ---");
  console.log("State Agency (Should succeed middleware check but fail business logic check if no access, or fail permissions check if restricted):");
  const saRes = await checkPostEndpoint(qprApproveUrl, saToken, "SA", { unitIds: ["dummy-unit-id"] });
  if (saRes.status === 500 && saRes.body.statusMessage.includes("Only Ministry Admins")) {
    console.log("✓ State Agency successfully rejected by service level validation.");
  } else {
    console.warn("✗ Unexpected behavior for State Agency approve-drop check.");
  }

  console.log("\nImplementing Agency (Should be blocked by middleware - 403):");
  const iaRes = await checkPostEndpoint(qprApproveUrl, iaToken, "IA", { unitIds: ["dummy-unit-id"] });
  if (iaRes.status === 403) {
    console.log("✓ Implementing Agency successfully blocked by middleware.");
  } else {
    console.warn("✗ Implementing Agency not blocked by middleware.");
  }

  await db.sequelize.close();
  console.log("=== QPR PERMISSIONS TEST COMPLETED ===");
  process.exit(0);
}

testPermissions().catch(err => {
  console.error("Verification script error:", err);
  process.exit(1);
});
