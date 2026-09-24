"use strict";

require("dotenv").config();
const db = require("../models");
const userService = require("../services/userService");
const { Op } = db.Sequelize;

const TOKEN =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJmNTJsOHR3Z3ZqNnVydG4iLCJwaG9uZU51bWJlciI6Ijk5OTk0NDQ0NTQiLCJpYXQiOjE3ODk0NTMzOTUsImV4cCI6MTgyMTAxMDk5NX0.TZJxd5oKUdQhvtSgPcKOiUO1xk-KFbbiH0hdKMqTN1k";
const ACTOR_ID = "f52l8twgvj6urtn";
const BASE = process.env.SMOKE_BASE_URL || "http://localhost:3000/api/v1/pms";
const headers = {
  Authorization: `Bearer ${TOKEN}`,
  "Content-Type": "application/json",
};

const api = async (method, path, body) => {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 500) };
  }
  return { status: res.status, json };
};

const getCounts = async (label) => {
  const { status, json } = await api(
    "GET",
    "/project/list-by-role?page=1&limit=1&bypassCache=true&onlyIncludeGeoTagEligibleProjects=true"
  );
  const d = json?.data || {};
  return {
    label,
    status,
    total: d.total ?? null,
    assigned: d.fieldOfficerAssignedCount ?? null,
    unassigned: d.fieldOfficerUnassignedCount ?? null,
  };
};

(async () => {
  const createdUserIds = [];
  const deactivatedUpIds = [];

  try {
    const admin = await db.users.findOne({
      attributes: ["Id"],
      include: [
        {
          model: db.roles,
          as: "role",
          attributes: ["name"],
          where: { name: { [Op.in]: ["Admin", "Ministry Admin"] } },
          required: true,
        },
      ],
      order: [["createdAt", "ASC"]],
    });
    if (!admin) throw new Error("No Admin/Ministry Admin actor for user create");
    const createActorId = admin.Id;

    // ---- Find a non-CGO project with exactly 1 bare nigrani unit ----
    const [foTarget] = await db.sequelize.query(
      `
      SELECT p."Id" AS "projectId", p."districtId", p."stateId", pud."Id" AS "unitId",
             p."projectUniqueId"
      FROM projects p
      INNER JOIN "projectUnitDetails" pud ON pud."projectId" = p."Id"
      WHERE p."cgoId" IS NULL
        AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
        AND COALESCE(pud."isNigrani", 0) = 1
        AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
        AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
        AND p."districtId" IS NOT NULL
        AND p."stateId" IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM "userProjects" up
          INNER JOIN users u ON u."Id" = up."userId"
          INNER JOIN roles r ON r."Id" = u."roleId"
          WHERE up."projectId" = pud."Id" AND up."isActive" = true
            AND r.name IN ('Field Officer', 'CGO Field Officer')
        )
        AND (
          SELECT COUNT(*) FROM "projectUnitDetails" x
          WHERE x."projectId" = p."Id"
            AND COALESCE(x."isNigrani", 0) = 1
            AND (x."isDeleted" IS NULL OR x."isDeleted" = 0)
            AND (x."droppedUnit" IS NULL OR x."droppedUnit" = 0)
        ) = 1
      ORDER BY p."Id"
      LIMIT 1
      `,
      { type: db.Sequelize.QueryTypes.SELECT }
    );
    if (!foTarget) throw new Error("No single-unit bare non-CGO project found");

    // ---- Find a CGO project with nigrani units; we'll clear FO assigns on ALL its units ----
    const [cgoProject] = await db.sequelize.query(
      `
      SELECT p."Id" AS "projectId", p."districtId", p."stateId", p."cgoId", p."projectUniqueId"
      FROM projects p
      WHERE p."cgoId" IS NOT NULL
        AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
        AND EXISTS (
          SELECT 1 FROM "projectUnitDetails" pud
          WHERE pud."projectId" = p."Id"
            AND COALESCE(pud."isNigrani", 0) = 1
            AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
            AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
        )
      ORDER BY p."Id"
      LIMIT 1
      `,
      { type: db.Sequelize.QueryTypes.SELECT }
    );
    if (!cgoProject) throw new Error("No CGO nigrani project found");

    const cgoUnits = await db.sequelize.query(
      `
      SELECT pud."Id" AS "unitId"
      FROM "projectUnitDetails" pud
      WHERE pud."projectId" = :projectId
        AND COALESCE(pud."isNigrani", 0) = 1
        AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
        AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
      `,
      {
        replacements: { projectId: cgoProject.projectId },
        type: db.Sequelize.QueryTypes.SELECT,
      }
    );

    // Soft-deactivate existing FO/CGO FO assignments on those CGO units
    const existing = await db.sequelize.query(
      `
      SELECT up."Id"
      FROM "userProjects" up
      INNER JOIN users u ON u."Id" = up."userId"
      INNER JOIN roles r ON r."Id" = u."roleId"
      WHERE up."projectId" IN (:unitIds)
        AND up."isActive" = true
        AND r.name IN ('Field Officer', 'CGO Field Officer')
      `,
      {
        replacements: { unitIds: cgoUnits.map((u) => u.unitId) },
        type: db.Sequelize.QueryTypes.SELECT,
      }
    );
    if (existing.length) {
      await db.userProjects.update(
        { isActive: false },
        { where: { Id: { [Op.in]: existing.map((e) => e.Id) } } }
      );
      deactivatedUpIds.push(...existing.map((e) => e.Id));
    }

    // Create FO in foTarget district
    const foRole = await db.roles.findOne({
      where: { name: "Field Officer" },
      attributes: ["Id"],
    });
    const cgoFoRole = await db.roles.findOne({
      where: { name: "CGO Field Officer" },
      attributes: ["Id"],
    });
    const stamp = Date.now().toString().slice(-6);
    const foUser = await userService.createUser(
      {
        firstName: "Test",
        lastName: "FOCount",
        email: `test.fo.count.${stamp}@example.com`,
        phoneNumber: `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`,
        password: `FoCount@${stamp}`,
        roleId: foRole.Id,
        stateId: foTarget.stateId,
        districtId: foTarget.districtId,
        username: `test.fo.count.${stamp}`,
      },
      createActorId
    );
    createdUserIds.push(foUser.Id);

    // Ensure a CGO FO exists for this cgo+district (create if needed)
    let cgoFo = await db.users.findOne({
      attributes: ["Id"],
      where: {
        cgoId: cgoProject.cgoId,
        districtId: cgoProject.districtId,
        roleId: cgoFoRole.Id,
        isActive: true,
      },
    });
    if (!cgoFo) {
      cgoFo = await userService.createUser(
        {
          firstName: "Test",
          lastName: "CgoFoCount",
          email: `test.cgofo.count.${stamp}@example.com`,
          phoneNumber: `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`,
          password: `CgoFo@${stamp}`,
          roleId: cgoFoRole.Id,
          stateId: cgoProject.stateId,
          districtId: cgoProject.districtId,
          cgoId: cgoProject.cgoId,
          username: `test.cgofo.count.${stamp}`,
        },
        createActorId
      );
      createdUserIds.push(cgoFo.Id);
    }

    console.log(
      JSON.stringify(
        {
          foTarget,
          foUserId: foUser.Id,
          cgoProject,
          cgoUnits,
          cgoFoUserId: cgoFo.Id,
          deactivatedAssignments: deactivatedUpIds.length,
        },
        null,
        2
      )
    );

    const baseline = await getCounts("baseline (CGO FO clears applied)");
    console.log("\n1 BASELINE", baseline);

    // Assign normal FO
    const foAssign = await api("POST", "/project/assign-officer", {
      userId: foUser.Id,
      projectIds: [foTarget.projectId],
      projectsToUnits: { [foTarget.projectId]: [foTarget.unitId] },
      remarks: "FO count smoke",
    });
    console.log("\n2 FO ASSIGN", {
      status: foAssign.status,
      data: foAssign.json?.data || foAssign.json,
    });

    const afterFo = await getCounts("after Field Officer assign");
    console.log("3 AFTER FO", afterFo);

    // Assign CGO FO to first CGO unit (project had all FO assigns cleared → should flip)
    const cgoUnitId = cgoUnits[0].unitId;
    const cgoAssign = await api("POST", "/project/assign-officer", {
      userId: cgoFo.Id,
      projectIds: [cgoProject.projectId],
      projectsToUnits: { [cgoProject.projectId]: [cgoUnitId] },
      remarks: "CGO FO count smoke",
    });
    console.log("\n4 CGO FO ASSIGN", {
      status: cgoAssign.status,
      data: cgoAssign.json?.data || cgoAssign.json,
    });

    const afterCgo = await getCounts("after CGO Field Officer assign");
    console.log("5 AFTER CGO FO", afterCgo);

    const summary = {
      foProject: foTarget.projectUniqueId,
      cgoProject: cgoProject.projectUniqueId,
      baseline,
      afterFoAssign: afterFo,
      afterCgoFoAssign: afterCgo,
      deltas: {
        foAssign: {
          assigned: afterFo.assigned - baseline.assigned,
          unassigned: afterFo.unassigned - baseline.unassigned,
        },
        cgoFoAssign: {
          assigned: afterCgo.assigned - afterFo.assigned,
          unassigned: afterCgo.unassigned - afterFo.unassigned,
        },
      },
      pass: {
        foMovedCounts:
          afterFo.assigned === baseline.assigned + 1 &&
          afterFo.unassigned === baseline.unassigned - 1,
        cgoFoMovedCounts:
          afterCgo.assigned === afterFo.assigned + 1 &&
          afterCgo.unassigned === afterFo.unassigned - 1,
      },
    };
    console.log("\nSUMMARY\n", JSON.stringify(summary, null, 2));
  } finally {
    // cleanup: reactivate deactivated, soft-deactivate new assignments from created users
    if (deactivatedUpIds.length) {
      await db.userProjects.update(
        { isActive: true },
        { where: { Id: { [Op.in]: deactivatedUpIds } } }
      );
    }
    if (createdUserIds.length) {
      await db.userProjects.update(
        { isActive: false },
        { where: { userId: { [Op.in]: createdUserIds }, isActive: true } }
      );
      await db.users.update(
        { isActive: false },
        { where: { Id: { [Op.in]: createdUserIds } } }
      );
    }
    await db.sequelize.close();
  }
})().catch(async (e) => {
  console.error("FAILED", e.message || e);
  if (e.stack) console.error(e.stack);
  try {
    await db.sequelize.close();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
