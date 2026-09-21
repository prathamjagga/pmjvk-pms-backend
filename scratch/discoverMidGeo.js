"use strict";
require("dotenv").config();
const db = require("../models");

(async () => {
  const [cgo] = await db.sequelize.query(`
    SELECT p."cgoId", p."stateId", p."districtId",
           COUNT(DISTINCT p."Id")::int AS pc, COUNT(pud."Id")::int AS uc
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND p."cgoId" IS NOT NULL
      AND p."stateId" IS NOT NULL
      AND p."districtId" IS NOT NULL
    GROUP BY p."cgoId", p."stateId", p."districtId"
    HAVING COUNT(pud."Id") BETWEEN 2 AND 50
    ORDER BY COUNT(pud."Id") DESC
    LIMIT 10
  `);
  console.log("cgo mid", JSON.stringify(cgo, null, 2));

  const [non] = await db.sequelize.query(`
    SELECT p."stateId", p."districtId",
           COUNT(DISTINCT p."Id")::int AS pc, COUNT(pud."Id")::int AS uc
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND p."cgoId" IS NULL
      AND p."stateId" IS NOT NULL
      AND p."districtId" IS NOT NULL
    GROUP BY p."stateId", p."districtId"
    HAVING COUNT(pud."Id") BETWEEN 4 AND 40 AND COUNT(DISTINCT p."Id") >= 2
    ORDER BY COUNT(pud."Id") DESC
    LIMIT 5
  `);
  console.log("non mid", JSON.stringify(non, null, 2));

  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
