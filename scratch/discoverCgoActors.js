"use strict";
require("dotenv").config();
const { Op } = require("sequelize");
const db = require("../models");

(async () => {
  const roles = await db.roles.findAll({
    where: {
      name: {
        [Op.in]: [
          "Admin",
          "Field Officer",
          "District Officer",
          "State Officer",
          "CGO Field Officer",
          "CGO District Officer",
          "CGO State Officer",
          "State Agency",
        ],
      },
    },
    attributes: ["Id", "name"],
    raw: true,
  });
  const byId = Object.fromEntries(roles.map((r) => [r.Id, r.name]));
  const cgoRoleIds = roles.filter((r) => r.name.startsWith("CGO ")).map((r) => r.Id);
  const soId = roles.find((r) => r.name === "State Officer")?.Id;

  const maps = await db.permissionMappings.findAll({
    where: {
      [Op.or]: [
        { actorRoleId: { [Op.in]: [...cgoRoleIds, soId].filter(Boolean) } },
        { targetRoleId: { [Op.in]: cgoRoleIds } },
      ],
    },
    attributes: ["actorRoleId", "targetRoleId", "permissionId", "scopeType"],
    include: [
      { model: db.appPermissions, as: "permission", attributes: ["slug"], required: false },
    ],
    limit: 200,
  });
  console.log(
    "maps",
    maps.map((m) => ({
      from: byId[m.actorRoleId] || m.actorRoleId,
      to: byId[m.targetRoleId] || m.targetRoleId,
      p: m.permission?.slug || m.permissionId,
      s: m.scopeType,
    }))
  );

  const other = await db.sequelize.query(
    `
    SELECT p."cgoId", COUNT(*)::int AS n
    FROM projects p
    WHERE p."districtId" = '04959f0d2518413'
      AND p."cgoId" IS NOT NULL
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
    GROUP BY p."cgoId"
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("CGOs in AMU district", other);

  const cgoPs = await db.sequelize.query(
    `
    SELECT p."Id" AS "projectId", pud."Id" AS "unitId"
    FROM projects p
    INNER JOIN "projectUnitDetails" pud ON pud."projectId" = p."Id"
    WHERE p."cgoId" = 'khnz5xss4lpp4q9'
      AND p."stateId" = '0ca16feeb329493'
      AND p."districtId" = '04959f0d2518413'
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("cgo units", cgoPs);

  const nonPs = await db.sequelize.query(
    `
    SELECT p."Id" AS "projectId", COUNT(pud."Id")::int AS units
    FROM projects p
    INNER JOIN "projectUnitDetails" pud ON pud."projectId" = p."Id"
    WHERE p."stateId" = 'ef374f4fb151418'
      AND p."districtId" = '7b55fa3258ed460'
      AND p."cgoId" IS NULL
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    GROUP BY p."Id"
    ORDER BY COUNT(pud."Id") DESC
    LIMIT 3
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("non-cgo sample projects", nonPs);

  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
