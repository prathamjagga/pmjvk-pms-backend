"use strict";
require("dotenv").config();
const db = require("../models");

(async () => {
  const cgoId = "5dmvchjtnyykmli";
  const stateId = "da938e5b4f0d41a"; // ASSAM — most KV projects

  const unitStats = await db.sequelize.query(
    `
    SELECT
      COUNT(DISTINCT p."Id")::int AS projects,
      COUNT(pud."Id")::int AS units,
      COUNT(pud."Id") FILTER (WHERE pud."isNigrani" = 1)::int AS nigrani1,
      COUNT(pud."Id") FILTER (WHERE pud."isNigrani" IS NULL)::int AS nigrani_null,
      COUNT(pud."Id") FILTER (WHERE pud."isDeleted" = 1)::int AS deleted_units,
      COUNT(pud."Id") FILTER (WHERE pud."droppedUnit" > 0)::int AS dropped_units
    FROM projects p
    LEFT JOIN "projectUnitDetails" pud ON pud."projectId" = p."Id"
    WHERE p."cgoId" = :cgoId
      AND p."stateId" = :stateId
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
    `,
    { replacements: { cgoId, stateId }, type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("ASSAM KV unit stats", unitStats);

  const anyUnits = await db.sequelize.query(
    `
    SELECT pud."Id", pud."isNigrani", pud."isDeleted", pud."droppedUnit", pud."projectId"
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE p."cgoId" = :cgoId
    LIMIT 10
    `,
    { replacements: { cgoId }, type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("any KV units sample", anyUnits);

  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
