"use strict";
require("dotenv").config();
const userService = require("../services/userService");
const db = require("../models");

(async () => {
  const adminId = "b5a364f0yg6qwbo";
  // CGO FO from last isolation run (AMU geo)
  const userId = "rtuks2klmm18fzt";
  const user = await db.users.findByPk(userId, {
    attributes: ["Id", "stateId", "districtId", "cgoId", "roleId"],
    include: [{ model: db.roles, as: "role", attributes: ["name"] }],
  });
  console.log("user", {
    Id: user?.Id,
    role: user?.role?.name,
    stateId: user?.stateId,
    districtId: user?.districtId,
    cgoId: user?.cgoId,
  });

  const res = await userService.getAllUsers({
    page: 1,
    size: 20,
    search: userId,
    officer: true,
    actorId: adminId,
  });
  // search may not match Id — use lastName stamp pattern or filter
  let row = (res.data || []).find((u) => u.Id === userId);
  if (!row) {
    const res2 = await userService.getAllUsers({
      page: 1,
      size: 100,
      search: "IsoCgoCreate",
      officer: true,
      actorId: adminId,
    });
    row = (res2.data || []).find((u) => u.Id === userId);
    console.log("via name search, total rows", res2.data?.length);
  }

  console.log("stats", row && {
    roleName: row.roleName,
    totalAssignedUnits: row.totalAssignedUnits,
    totalUnitsInDistrict: row.totalUnitsInDistrict,
    totalUnitsInState: row.totalUnitsInState,
    totalAssignableUnits: row.totalAssignableUnits,
    totalUnassignedUnits: row.totalUnassignedUnits,
  });

  // expected: district AMU CGO units = 2; state may be more for same cgo
  const stateUnits = await db.sequelize.query(
    `
    SELECT COUNT(pud."Id")::int AS uc
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE p."stateId" = :stateId
      AND p."cgoId" = :cgoId
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    `,
    {
      replacements: { stateId: user.stateId, cgoId: user.cgoId },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
  const anyCgoState = await db.sequelize.query(
    `
    SELECT COUNT(pud."Id")::int AS uc
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE p."stateId" = :stateId
      AND p."cgoId" IS NOT NULL
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    `,
    {
      replacements: { stateId: user.stateId },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
  console.log("expected own-cgo state units", stateUnits[0].uc);
  console.log("any-cgo state units (old behavior)", anyCgoState[0].uc);
  console.log(
    "match own-cgo?",
    row && row.totalUnitsInState === stateUnits[0].uc
  );

  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
