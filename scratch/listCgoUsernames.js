"use strict";
require("dotenv").config();
const db = require("../models");
const userService = require("../services/userService");

(async () => {
  const rows = await db.sequelize.query(
    `
    SELECT u."Id", u.name, u.username, u.email, u."phoneNumber",
           u."cgoId", c.name AS cgo, r.name AS role
    FROM users u
    JOIN roles r ON r."Id" = u."roleId"
    LEFT JOIN cgos c ON c."Id" = u."cgoId"
    WHERE r.name IN (
      'CGO( Central Government Organization)',
      'CGO Field Officer',
      'CGO District Officer',
      'CGO State Officer'
    )
      AND u."cgoId" IS NOT NULL
    ORDER BY r.name, u."createdAt" DESC
    LIMIT 20
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );

  for (const row of rows) {
    row.emailDecrypted = await userService.decryptFieldIfEncrypted(row.email);
    row.phoneDecrypted = await userService.decryptFieldIfEncrypted(row.phoneNumber);
    row.usernameDecrypted = await userService.decryptFieldIfEncrypted(row.username);
  }

  console.log(JSON.stringify(rows, null, 2));
  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
