"use strict";
require("dotenv").config();
const db = require("../models");
const projectService = require("../services/projectService");

(async () => {
  const other = await db.sequelize.query(
    `
    SELECT p."Id", p."cgoId"
    FROM projects p
    WHERE p."cgoId" IS NOT NULL
      AND p."cgoId" <> 'khnz5xss4lpp4q9'
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
    LIMIT 2
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("otherCgoProjects", other);

  const r = await projectService.assignOfficer({
    userId: "fnckase2d99rr63", // AMU CGO FO from latest run
    projectIds: other.map((p) => p.Id),
    actorId: "b5a364f0yg6qwbo",
    remarks: "cross-cgo should filter",
  });
  console.log({
    projectIds: r.projectIds,
    createdCount: r.createdCount,
    ok: r.projectIds.length === 0 && r.createdCount === 0,
  });

  await db.sequelize.close();
  process.exit(r.projectIds.length === 0 && r.createdCount === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
