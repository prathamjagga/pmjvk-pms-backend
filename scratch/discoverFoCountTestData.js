"use strict";

require("dotenv").config();
const db = require("../models");

(async () => {
  const bareNonCgo = await db.sequelize.query(
    `
    SELECT p."districtId", p."stateId", COUNT(DISTINCT p."Id")::int AS projects,
           COUNT(pud."Id")::int AS units
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE p."cgoId" IS NULL
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND p."districtId" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM "userProjects" up
        INNER JOIN users u ON u."Id" = up."userId"
        INNER JOIN roles r ON r."Id" = u."roleId"
        WHERE up."projectId" = pud."Id" AND up."isActive" = true
          AND r.name IN ('Field Officer', 'CGO Field Officer')
      )
    GROUP BY p."districtId", p."stateId"
    ORDER BY units DESC
    LIMIT 5
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );

  const bareCgo = await db.sequelize.query(
    `
    SELECT p."districtId", p."stateId", p."cgoId", COUNT(DISTINCT p."Id")::int AS projects,
           COUNT(pud."Id")::int AS units
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE p."cgoId" IS NOT NULL
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND p."districtId" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM "userProjects" up
        INNER JOIN users u ON u."Id" = up."userId"
        INNER JOIN roles r ON r."Id" = u."roleId"
        WHERE up."projectId" = pud."Id" AND up."isActive" = true
          AND r.name IN ('Field Officer', 'CGO Field Officer')
      )
    GROUP BY p."districtId", p."stateId", p."cgoId"
    ORDER BY units DESC
    LIMIT 5
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );

  console.log("bareNonCgo", bareNonCgo);
  console.log("bareCgo", bareCgo);

  for (const row of bareNonCgo.slice(0, 5)) {
    const fo = await db.sequelize.query(
      `
      SELECT u."Id", u.name, u."districtId", u."stateId"
      FROM users u JOIN roles r ON r."Id" = u."roleId"
      WHERE r.name = 'Field Officer'
        AND u."districtId" = :d
        AND COALESCE(u."isActive", true) = true
      LIMIT 3
      `,
      { replacements: { d: row.districtId }, type: db.Sequelize.QueryTypes.SELECT }
    );
    console.log("FO for", row.districtId, fo);
  }

  for (const row of bareCgo.slice(0, 5)) {
    const fo = await db.sequelize.query(
      `
      SELECT u."Id", u.name, u."districtId", u."cgoId"
      FROM users u JOIN roles r ON r."Id" = u."roleId"
      WHERE r.name = 'CGO Field Officer'
        AND u."districtId" = :d
        AND u."cgoId" = :c
        AND COALESCE(u."isActive", true) = true
      LIMIT 3
      `,
      {
        replacements: { d: row.districtId, c: row.cgoId },
        type: db.Sequelize.QueryTypes.SELECT,
      }
    );
    console.log("CGO FO for", row.districtId, row.cgoId, fo);

    // also any CGO FO for that cgo regardless of district
    if (!fo.length) {
      const any = await db.sequelize.query(
        `
        SELECT u."Id", u.name, u."districtId", u."cgoId"
        FROM users u JOIN roles r ON r."Id" = u."roleId"
        WHERE r.name = 'CGO Field Officer'
          AND u."cgoId" = :c
          AND COALESCE(u."isActive", true) = true
        LIMIT 5
        `,
        { replacements: { c: row.cgoId }, type: db.Sequelize.QueryTypes.SELECT }
      );
      console.log("  any CGO FO for cgo", any);
    }
  }

  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
