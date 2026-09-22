"use strict";

require("dotenv").config();
const jwt = require("jsonwebtoken");
const db = require("../models");
const projectService = require("../services/projectService");
const utils = require("../utils/generateUniqueId");

const BASE = process.env.SMOKE_BASE_URL || "http://localhost:3000/api/v1/pms";
const KV_CGO_ID = "5dmvchjtnyykmli"; // Kendriya Vidyalay Sangathan
const ASSAM_STATE_ID = "da938e5b4f0d41a";

const assert = (cond, msg, detail) => {
  if (!cond) throw new Error(msg + (detail ? ` | ${detail}` : ""));
};

const makeToken = (user) =>
  jwt.sign(
    { userId: user.Id, tokenVersion: user.tokenVersion ?? 1 },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );

(async () => {
  let tempUserId = null;
  let touchedUnitIds = [];
  let createdAssignmentIds = [];

  try {
    const cgo = await db.cgos.findByPk(KV_CGO_ID, { attributes: ["Id", "name"] });
    assert(cgo, "Kendriya Vidyalay Sangathan CGO not found");

    const role = await db.roles.findOne({
      where: { name: "CGO State Officer" },
      attributes: ["Id", "name"],
    });
    assert(role, "CGO State Officer role not found");

    const admin = await db.users.findOne({
      attributes: ["Id", "tokenVersion"],
      include: [
        {
          model: db.roles,
          as: "role",
          attributes: ["name"],
          where: { name: ["Admin", "Ministry Admin"] },
          required: true,
        },
      ],
    });
    assert(admin, "Admin actor not found");

    // Pick a few ASSAM KV projects/units and temporarily mark nigrani-eligible
    const candidateUnits = await db.sequelize.query(
      `
      SELECT pud."Id" AS "unitId", p."Id" AS "projectId"
      FROM "projectUnitDetails" pud
      INNER JOIN projects p ON p."Id" = pud."projectId"
      WHERE p."cgoId" = :cgoId
        AND p."stateId" = :stateId
        AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
        AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
        AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" = 0)
      ORDER BY p."Id", pud."Id"
      LIMIT 8
      `,
      {
        replacements: { cgoId: KV_CGO_ID, stateId: ASSAM_STATE_ID },
        type: db.Sequelize.QueryTypes.SELECT,
      }
    );
    assert(candidateUnits.length > 0, "No ASSAM KV units found to seed as nigrani");

    touchedUnitIds = candidateUnits.map((u) => u.unitId);
    const expectedProjectIds = [...new Set(candidateUnits.map((u) => u.projectId))];

    await db.projectUnitDetails.update(
      { isNigrani: 1 },
      { where: { Id: touchedUnitIds } }
    );

    // Create temp KV CGO State Officer (ASSAM)
    tempUserId = utils.genrateUUI();
    const stamp = Date.now().toString().slice(-6);
    await db.users.create({
      Id: tempUserId,
      firstName: "SmokeKV",
      lastName: `CgoSO${stamp}`,
      name: `SmokeKV CgoSO${stamp}`,
      phoneNumber: `9${stamp}${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`.slice(0, 10),
      roleId: role.Id,
      stateId: ASSAM_STATE_ID,
      cgoId: KV_CGO_ID,
      tokenVersion: 1,
    });

    console.log("fixtures", {
      cgo: { Id: cgo.Id, name: cgo.name },
      officer: {
        Id: tempUserId,
        role: role.name,
        stateId: ASSAM_STATE_ID,
        state: "ASSAM",
        cgoId: KV_CGO_ID,
      },
      actor: { Id: admin.Id, role: admin.role?.name },
      seededNigraniUnits: touchedUnitIds.length,
      expectedProjects: expectedProjectIds.length,
      expectedProjectIds,
    });

    // --- Service: Admin actor, NO projectIds ---
    const serviceResult = await projectService.assignOfficer({
      userId: tempUserId,
      actorId: admin.Id, // previously would skip; now ignored for auto-scope
      remarks: "smoke KV CGO SO auto-scope service",
    });

    assert(!serviceResult.skipped, "should not skip when actor is Admin");
    assert(
      serviceResult.projectIds.length === expectedProjectIds.length,
      "service project count",
      `got=${serviceResult.projectIds.length} expected=${expectedProjectIds.length}`
    );
    assert(
      expectedProjectIds.every((id) => serviceResult.projectIds.includes(id)),
      "service missing expected ASSAM KV projects"
    );
    assert(
      serviceResult.projectIds.every((id) => expectedProjectIds.includes(id)),
      "service returned unexpected projects"
    );
    assert(serviceResult.createdCount > 0, "service should create assignments");

    // userProjects.projectId stores unit Id
    const assignedRows = await db.sequelize.query(
      `
      SELECT DISTINCT p."Id" AS "projectId", p."cgoId", p."stateId"
      FROM "userProjects" up
      INNER JOIN "projectUnitDetails" pud ON pud."Id" = up."projectId"
      INNER JOIN projects p ON p."Id" = pud."projectId"
      WHERE up."userId" = :userId
        AND up."isActive" = true
      `,
      {
        replacements: { userId: tempUserId },
        type: db.Sequelize.QueryTypes.SELECT,
      }
    );
    assert(
      assignedRows.every(
        (r) => r.cgoId === KV_CGO_ID && r.stateId === ASSAM_STATE_ID
      ),
      "assignments must be only Kendriya + ASSAM"
    );

    createdAssignmentIds = (
      await db.userProjects.findAll({
        where: { userId: tempUserId, isActive: true },
        attributes: ["Id"],
      })
    ).map((r) => r.Id);

    console.log("service OK", {
      skipped: !!serviceResult.skipped,
      projectIds: serviceResult.projectIds.length,
      createdCount: serviceResult.createdCount,
      deactivatedCount: serviceResult.deactivatedCount,
      assignedProjects: assignedRows.length,
      assignedUnits: createdAssignmentIds.length,
    });

    // Soft-delete before HTTP rerun (partial unique on userId+projectId where isActive)
    if (createdAssignmentIds.length) {
      await db.userProjects.update(
        { isActive: false },
        { where: { Id: createdAssignmentIds } }
      );
    }

    // --- HTTP API ---
    const token = makeToken(admin);
    const res = await fetch(`${BASE}/project/assign-officer`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "x-client": "mobile",
      },
      body: JSON.stringify({
        userId: tempUserId,
        remarks: "smoke KV CGO SO auto-scope http",
      }),
    });
    const payload = await res.json();
    assert(res.status === 200, "HTTP failed", JSON.stringify(payload));
    assert(!payload?.data?.skipped, "HTTP should not skip for Admin");
    assert(
      (payload?.data?.projectIds || []).length === expectedProjectIds.length,
      "HTTP project count",
      `got=${payload?.data?.projectIds?.length} expected=${expectedProjectIds.length}`
    );

    createdAssignmentIds = (
      await db.userProjects.findAll({
        where: { userId: tempUserId, isActive: true },
        attributes: ["Id"],
      })
    ).map((r) => r.Id);

    console.log("http OK", {
      status: res.status,
      skipped: !!payload.data.skipped,
      projectIds: payload.data.projectIds?.length,
      createdCount: payload.data.createdCount,
      assignedUnits: createdAssignmentIds.length,
    });

    console.log(
      "ALL CHECKS PASSED — Kendriya Vidyalay Sangathan CGO State Officer auto-scope (no explicit projectIds)"
    );
  } catch (err) {
    console.error("FAILED:", err.message);
    console.error(err);
    process.exitCode = 1;
  } finally {
    try {
      if (tempUserId) {
        await db.userProjects.update(
          { isActive: false },
          { where: { userId: tempUserId, isActive: true } }
        );
        await db.userProjects.destroy({ where: { userId: tempUserId } });
      }
      if (touchedUnitIds.length) {
        await db.projectUnitDetails.update(
          { isNigrani: 0 },
          { where: { Id: touchedUnitIds } }
        );
      }
      if (tempUserId) {
        await db.users.destroy({ where: { Id: tempUserId } });
      }
      console.log("cleanup done", {
        assignmentsClearedForUser: tempUserId,
        unitsRestored: touchedUnitIds.length,
        userDeleted: !!tempUserId,
      });
    } catch (cleanupErr) {
      console.error("cleanup error", cleanupErr.message);
    }
    await db.sequelize.close().catch(() => {});
  }
})();
