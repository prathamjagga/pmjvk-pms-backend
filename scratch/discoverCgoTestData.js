"use strict";
require("dotenv").config();

const { Op } = require("sequelize");
const db = require("../models");

(async () => {
  const roles = await db.roles.findAll({
    where: { name: { [Op.iLike]: "%CGO%" } },
    attributes: ["Id", "name", "label"],
    raw: true,
  });
  console.log("CGO roles:", JSON.stringify(roles, null, 2));

  const [cgoProj] = await db.sequelize.query(`
    SELECT COUNT(*)::int AS n, COUNT(DISTINCT "cgoId")::int AS cgos
    FROM projects
    WHERE "cgoId" IS NOT NULL
      AND ("isDeleted" IS NULL OR "isDeleted" = 0)
  `);
  console.log("CGO projects:", cgoProj);

  const [non] = await db.sequelize.query(`
    SELECT COUNT(*)::int AS n
    FROM projects
    WHERE "cgoId" IS NULL
      AND ("isDeleted" IS NULL OR "isDeleted" = 0)
  `);
  console.log("Non-CGO projects:", non);

  const [cgoGeo] = await db.sequelize.query(`
    SELECT
      p."cgoId",
      c.name AS "cgoName",
      p."stateId",
      p."districtId",
      COUNT(DISTINCT p."Id")::int AS "projectCount",
      COUNT(pud."Id")::int AS "unitCount"
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    LEFT JOIN cgos c ON c."Id" = p."cgoId"
    WHERE COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND p."cgoId" IS NOT NULL
      AND p."stateId" IS NOT NULL
      AND p."districtId" IS NOT NULL
    GROUP BY p."cgoId", c.name, p."stateId", p."districtId"
    HAVING COUNT(DISTINCT p."Id") >= 1 AND COUNT(pud."Id") >= 1
    ORDER BY COUNT(pud."Id") DESC
    LIMIT 5
  `);
  console.log("Top CGO geos:", JSON.stringify(cgoGeo, null, 2));

  const [nonGeo] = await db.sequelize.query(`
    SELECT
      p."stateId",
      p."districtId",
      COUNT(DISTINCT p."Id")::int AS "projectCount",
      COUNT(pud."Id")::int AS "unitCount"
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
    HAVING COUNT(DISTINCT p."Id") >= 2 AND COUNT(pud."Id") >= 2
    ORDER BY COUNT(pud."Id") DESC
    LIMIT 3
  `);
  console.log("Top non-CGO geos:", JSON.stringify(nonGeo, null, 2));

  const actors = await db.users.findAll({
    attributes: ["Id", "roleId", "stateId", "districtId", "cgoId"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
    where: { isActive: true },
    limit: 200,
  });
  const byRole = {};
  for (const u of actors) {
    const n = u.role?.name || "?";
    byRole[n] = (byRole[n] || 0) + 1;
  }
  console.log("Active user counts by role (sample):", byRole);

  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
