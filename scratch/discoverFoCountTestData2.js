"use strict";

require("dotenv").config();
const db = require("../models");

(async () => {
  const [cgoNigrani] = await db.sequelize.query(
    `
    SELECT COUNT(*)::int AS n,
           COUNT(*) FILTER (WHERE p."cgoId" IS NOT NULL)::int AS cgo,
           COUNT(*) FILTER (
             WHERE p."cgoId" IS NOT NULL
               AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
               AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
           )::int AS cgo_active
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE COALESCE(pud."isNigrani", 0) = 1
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("nigrani units", cgoNigrani);

  const cgoWithAssign = await db.sequelize.query(
    `
    SELECT p."cgoId", p."districtId", COUNT(DISTINCT pud."Id")::int AS units,
           COUNT(DISTINCT CASE WHEN up."Id" IS NOT NULL THEN pud."Id" END)::int AS assigned_units
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    LEFT JOIN "userProjects" up ON up."projectId" = pud."Id" AND up."isActive" = true
    LEFT JOIN users u ON u."Id" = up."userId"
    LEFT JOIN roles r ON r."Id" = u."roleId" AND r.name IN ('Field Officer', 'CGO Field Officer')
    WHERE p."cgoId" IS NOT NULL
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
    GROUP BY p."cgoId", p."districtId"
    HAVING COUNT(DISTINCT pud."Id") > 0
    ORDER BY units DESC
    LIMIT 10
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("cgo districts", cgoWithAssign);

  const foCount = await db.sequelize.query(
    `
    SELECT r.name, COUNT(*)::int AS n,
           COUNT(u."districtId")::int AS with_district
    FROM users u
    JOIN roles r ON r."Id" = u."roleId"
    WHERE r.name IN ('Field Officer', 'CGO Field Officer')
      AND COALESCE(u."isActive", true) = true
    GROUP BY r.name
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("officer pops", foCount);

  // Any FO at all with district
  const fos = await db.sequelize.query(
    `
    SELECT u."Id", u."districtId", u."stateId", d.name AS district
    FROM users u
    JOIN roles r ON r."Id" = u."roleId"
    LEFT JOIN districts d ON d."Id" = u."districtId"
    WHERE r.name = 'Field Officer' AND u."districtId" IS NOT NULL
      AND COALESCE(u."isActive", true) = true
    LIMIT 5
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("sample FOs", fos);

  const cgoFos = await db.sequelize.query(
    `
    SELECT u."Id", u."districtId", u."cgoId", u."stateId"
    FROM users u
    JOIN roles r ON r."Id" = u."roleId"
    WHERE r.name = 'CGO Field Officer'
      AND COALESCE(u."isActive", true) = true
    LIMIT 10
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("sample CGO FOs", cgoFos);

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
