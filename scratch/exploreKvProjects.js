"use strict";
require("dotenv").config();
const db = require("../models");

(async () => {
  const cgoId = "5dmvchjtnyykmli"; // Kendriya Vidyalay Sangathan
  const projects = await db.sequelize.query(
    `
    SELECT p."stateId", s.name AS state, COUNT(*)::int AS projects,
           COUNT(*) FILTER (
             WHERE EXISTS (
               SELECT 1 FROM "projectUnitDetails" pud
               WHERE pud."projectId" = p."Id"
                 AND COALESCE(pud."isNigrani", 0) = 1
                 AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
                 AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
             )
           )::int AS with_nigrani
    FROM projects p
    LEFT JOIN states s ON s."Id" = p."stateId"
    WHERE p."cgoId" = :cgoId
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
    GROUP BY p."stateId", s.name
    ORDER BY with_nigrani DESC, projects DESC
    `,
    { replacements: { cgoId }, type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("KV projects by state", projects);

  const sample = await db.sequelize.query(
    `
    SELECT p."Id", p."projectUniqueId", p."stateId", p."districtId"
    FROM projects p
    WHERE p."cgoId" = :cgoId
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND EXISTS (
        SELECT 1 FROM "projectUnitDetails" pud
        WHERE pud."projectId" = p."Id"
          AND COALESCE(pud."isNigrani", 0) = 1
          AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
          AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
      )
    LIMIT 5
    `,
    { replacements: { cgoId }, type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("sample eligible", sample);

  const role = await db.roles.findOne({
    where: { name: "CGO State Officer" },
    attributes: ["Id", "name"],
    raw: true,
  });
  console.log("role", role);

  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
