"use strict";
require("dotenv").config();
const db = require("../models");

(async () => {
  const rows = await db.sequelize.query(
    `
    SELECT p."cgoId",
           COUNT(DISTINCT p."Id")::int AS pc,
           COUNT(pud."Id")::int AS uc
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE p."districtId" = '04959f0d2518413'
      AND p."cgoId" IS NOT NULL
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    GROUP BY p."cgoId"
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("by cgo", rows);

  const tot = await db.sequelize.query(
    `
    SELECT COUNT(pud."Id")::int AS uc,
           COUNT(DISTINCT p."Id")::int AS pc
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE p."districtId" = '04959f0d2518413'
      AND p."cgoId" IS NOT NULL
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("total assignable CGO in district", tot);

  // non-cgo in mid geo
  const non = await db.sequelize.query(
    `
    SELECT COUNT(pud."Id")::int AS uc,
           COUNT(DISTINCT p."Id")::int AS pc
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE p."districtId" = '7b55fa3258ed460'
      AND p."cgoId" IS NULL
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("total assignable non-CGO mid district", non);

  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
