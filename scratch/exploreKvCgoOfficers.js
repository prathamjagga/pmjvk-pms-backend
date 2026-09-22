"use strict";
require("dotenv").config();
const db = require("../models");

(async () => {
  const cgos = await db.cgos.findAll({ attributes: ["Id", "name"], raw: true });
  const kv = cgos.filter((c) => /kendriya|vidyalaya|vidya/i.test(c.name || ""));
  console.log("kv cgos", kv);

  const targets = kv.length ? kv : cgos.slice(0, 5);
  for (const c of targets) {
    const roles = await db.sequelize.query(
      `
      SELECT r.name, COUNT(*)::int AS n,
             COUNT(u."stateId")::int AS with_state
      FROM users u
      JOIN roles r ON r."Id" = u."roleId"
      WHERE u."cgoId" = :id
      GROUP BY r.name
      ORDER BY n DESC
      `,
      { replacements: { id: c.Id }, type: db.Sequelize.QueryTypes.SELECT }
    );
    console.log("\n", c.name, c.Id, roles);

    const sos = await db.sequelize.query(
      `
      SELECT u."Id", u.name, u."firstName", u."lastName", u."stateId", u."districtId", u."cgoId", r.name AS role
      FROM users u
      JOIN roles r ON r."Id" = u."roleId"
      WHERE u."cgoId" = :id
        AND r.name ILIKE '%CGO%State%'
      LIMIT 10
      `,
      { replacements: { id: c.Id }, type: db.Sequelize.QueryTypes.SELECT }
    );
    console.log("state officers", sos);
  }

  // also any CGO State Officer whose cgo name has kendriya
  const any = await db.sequelize.query(
    `
    SELECT u."Id", u.name, u."stateId", u."districtId", u."cgoId", c.name AS cgo, r.name AS role
    FROM users u
    JOIN roles r ON r."Id" = u."roleId"
    JOIN cgos c ON c."Id" = u."cgoId"
    WHERE r.name = 'CGO State Officer'
      AND c.name ILIKE '%kendriya%'
    LIMIT 20
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("\nany KV CGO SO", any);

  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
