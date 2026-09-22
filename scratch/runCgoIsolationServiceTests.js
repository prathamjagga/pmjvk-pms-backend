"use strict";
/**
 * Real-DB service-level integration tests: CGO vs normal officer isolation.
 *
 * Covers:
 *  - assignOfficer (explicit projectIds + auto-scope)
 *  - createUser auto-assign
 *  - getProjectListByRole role-based listing
 *  - getAssignableUnitsForProject (+ cgoFieldOfficerAssigned)
 *  - getAllUsers officer=true counts
 *  - removeFieldOfficerAssignmentsForProject
 *
 * Usage: node scratch/runCgoIsolationServiceTests.js
 */
require("dotenv").config();

const { Op } = require("sequelize");
const db = require("../models");
const userService = require("../services/userService");
const projectService = require("../services/projectService");

const ROLE_NAMES = {
  ADMIN: "Admin",
  FO: "Field Officer",
  DO: "District Officer",
  SO: "State Officer",
  CGO_FO: "CGO Field Officer",
  CGO_DO: "CGO District Officer",
  CGO_SO: "CGO State Officer",
};

const CGO = {
  cgoId: "khnz5xss4lpp4q9",
  stateId: "0ca16feeb329493",
  districtId: "04959f0d2518413",
};
const NON = {
  stateId: "ef374f4fb151418",
  districtId: "7b55fa3258ed460",
};

const stamp = `${Date.now()}`.slice(-8);
const phone = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

const results = [];
const pass = (name, detail) => {
  results.push({ name, ok: true, detail });
  console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
};
const fail = (name, detail) => {
  results.push({ name, ok: false, detail });
  console.error(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`);
};
const assert = (name, cond, detail) => {
  if (cond) pass(name, detail);
  else fail(name, detail);
};

const activeAssignmentCount = async (userId) =>
  db.userProjects.count({ where: { userId, isActive: true } });

const assignmentUnitProjectCgoIds = async (userId) => {
  const rows = await db.userProjects.findAll({
    where: { userId, isActive: true },
    attributes: ["projectId"],
    include: [
      {
        model: db.projectUnitDetails,
        as: "unitDetails",
        attributes: ["projectId"],
        required: true,
        include: [
          {
            model: db.projects,
            as: "project",
            attributes: ["Id", "cgoId"],
            required: true,
          },
        ],
      },
    ],
  });
  return rows.map((r) => ({
    unitId: r.projectId,
    projectId: r.unitDetails?.projectId,
    cgoId: r.unitDetails?.project?.cgoId ?? null,
  }));
};

const listProjectIdsByRole = async (actorId, extras = {}) => {
  const {
    stateId = null,
    districtId = null,
    cgoId = null,
    fieldOfficerAssigned = null,
    cgoFieldOfficerAssigned = null,
  } = extras;

  const result = await projectService.getProjectListByRole(
    "",
    1,
    100,
    "false",
    null,
    stateId,
    districtId,
    cgoId,
    null,
    null,
    "true",
    fieldOfficerAssigned,
    "false",
    null,
    null,
    cgoFieldOfficerAssigned,
    "true",
    actorId,
    "false",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    "true",
    "true"
  );
  return Array.isArray(result?.data) ? result.data : [];
};

const projectCgoMap = async (projectIds) => {
  if (!projectIds.length) return new Map();
  const rows = await db.projects.findAll({
    where: { Id: { [Op.in]: projectIds } },
    attributes: ["Id", "cgoId"],
    raw: true,
  });
  return new Map(rows.map((r) => [r.Id, r.cgoId ?? null]));
};

const findOfficerInGetAllUsers = async (actorId, search, userId) => {
  const res = await userService.getAllUsers({
    page: 1,
    size: 50,
    search,
    officer: true,
    actorId,
  });
  const rows = res?.data || [];
  return rows.find((u) => String(u.Id) === String(userId)) || null;
};

const createOfficer = async (actorId, spec) => {
  const user = await userService.createUser(
    {
      firstName: spec.firstName,
      lastName: spec.lastName,
      phoneNumber: spec.phoneNumber || phone(),
      password: spec.password || `CgoIso#${stamp}`,
      roleId: spec.roleId,
      stateId: spec.stateId,
      districtId: spec.districtId,
      cgoId: spec.cgoId ?? null,
      username: spec.username,
      email: `${spec.username}@example.com`,
    },
    actorId
  );
  return user;
};

(async () => {
  console.log(`\n=== CGO isolation service tests (${stamp}) ===\n`);

  const roles = await db.roles.findAll({
    where: { name: { [Op.in]: Object.values(ROLE_NAMES) } },
    attributes: ["Id", "name"],
    raw: true,
  });
  const roleId = Object.fromEntries(roles.map((r) => [r.name, r.Id]));
  for (const name of Object.values(ROLE_NAMES)) {
    if (!roleId[name]) throw new Error(`Missing role: ${name}`);
  }

  const admin = await db.users.findOne({
    where: { isActive: true, roleId: roleId[ROLE_NAMES.ADMIN] },
    attributes: ["Id"],
    order: [["createdAt", "ASC"]],
  });
  if (!admin) throw new Error("No Admin user found");
  const adminId = admin.Id;
  console.log("Admin actor:", adminId);

  const cgoUnits = await db.sequelize.query(
    `
    SELECT p."Id" AS "projectId", pud."Id" AS "unitId"
    FROM projects p
    INNER JOIN "projectUnitDetails" pud ON pud."projectId" = p."Id"
    WHERE p."cgoId" = :cgoId
      AND p."stateId" = :stateId
      AND p."districtId" = :districtId
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    ORDER BY p."Id", pud."Id"
    `,
    {
      replacements: CGO,
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
  if (cgoUnits.length < 2) {
    throw new Error(`Expected >=2 CGO units, got ${cgoUnits.length}`);
  }
  const cgoProjectIds = [...new Set(cgoUnits.map((u) => u.projectId))];
  const expectedCgoUnitCount = cgoUnits.length;
  console.log(
    `CGO geo: ${cgoProjectIds.length} projects, ${expectedCgoUnitCount} units`,
    cgoProjectIds
  );

  const nonProjects = await db.sequelize.query(
    `
    SELECT p."Id" AS "projectId", COUNT(pud."Id")::int AS units
    FROM projects p
    INNER JOIN "projectUnitDetails" pud ON pud."projectId" = p."Id"
    WHERE p."stateId" = :stateId
      AND p."districtId" = :districtId
      AND p."cgoId" IS NULL
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    GROUP BY p."Id"
    ORDER BY COUNT(pud."Id") DESC
    LIMIT 3
    `,
    {
      replacements: NON,
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
  if (nonProjects.length < 2) {
    throw new Error("Need >=2 non-CGO projects in mid geo");
  }
  const nonProjectIds = nonProjects.map((p) => p.projectId);
  const nonUnitTotalRow = await db.sequelize.query(
    `
    SELECT COUNT(pud."Id")::int AS uc
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    WHERE p."stateId" = :stateId
      AND p."districtId" = :districtId
      AND p."cgoId" IS NULL
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    `,
    {
      replacements: NON,
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
  const expectedNonUnitCount = nonUnitTotalRow[0].uc;
  console.log(
    `Non-CGO mid geo: ${expectedNonUnitCount} units; sample projects`,
    nonProjectIds
  );

  // ---- create base officers (Admin: auto-assign skipped) ----
  const password = `CgoIso#${stamp}`;
  const mk = (key, roleName, geo, withCgo) => ({
    key,
    roleName,
    roleId: roleId[roleName],
    firstName: `Iso${key}`,
    lastName: `T${stamp}`,
    username: `iso_${key}_${stamp}`.toLowerCase(),
    phoneNumber: phone(),
    password,
    stateId: geo.stateId,
    districtId: geo.districtId,
    cgoId: withCgo ? CGO.cgoId : null,
  });

  const specs = [
    mk("cgoSO", ROLE_NAMES.CGO_SO, CGO, true),
    mk("cgoDO", ROLE_NAMES.CGO_DO, CGO, true),
    mk("cgoFO", ROLE_NAMES.CGO_FO, CGO, true),
    mk("cgoFO_x", ROLE_NAMES.CGO_FO, CGO, true),
    mk("cgoFO_auto", ROLE_NAMES.CGO_FO, CGO, true),
    mk("so", ROLE_NAMES.SO, NON, false),
    mk("do", ROLE_NAMES.DO, NON, false),
    mk("fo", ROLE_NAMES.FO, NON, false),
    mk("fo_x", ROLE_NAMES.FO, NON, false),
    mk("fo_auto", ROLE_NAMES.FO, NON, false),
  ];

  const users = {};
  for (const spec of specs) {
    const user = await createOfficer(adminId, spec);
    const assigned = await activeAssignmentCount(user.Id);
    users[spec.key] = { ...spec, userId: user.Id, createAssigned: assigned };
    console.log(
      `created ${spec.key}=${user.Id} role=${spec.roleName} createAssigned=${assigned}`
    );
  }

  assert(
    "Admin createUser does not auto-assign (CGO FO)",
    users.cgoFO.createAssigned === 0,
    `assigned=${users.cgoFO.createAssigned}`
  );
  assert(
    "Admin createUser does not auto-assign (normal FO)",
    users.fo.createAssigned === 0,
    `assigned=${users.fo.createAssigned}`
  );

  // ---- assignOfficer explicit projectIds ----
  const cgoExplicitOk = await projectService.assignOfficer({
    userId: users.cgoFO_x.userId,
    projectIds: cgoProjectIds,
    actorId: adminId,
    remarks: `iso cgo explicit ${stamp}`,
  });
  assert(
    "assignOfficer explicit: CGO FO + CGO projects assigns units",
    cgoExplicitOk.createdCount === expectedCgoUnitCount &&
      cgoExplicitOk.projectIds.length === cgoProjectIds.length,
    `created=${cgoExplicitOk.createdCount} projects=${cgoExplicitOk.projectIds.length}`
  );

  const cgoExplicitBad = await projectService.assignOfficer({
    userId: users.cgoFO.userId,
    projectIds: nonProjectIds,
    actorId: adminId,
    remarks: `iso cgo rejects non-cgo ${stamp}`,
  });
  assert(
    "assignOfficer explicit: CGO FO + non-CGO projects filtered out",
    cgoExplicitBad.projectIds.length === 0 && cgoExplicitBad.createdCount === 0,
    `projects=${cgoExplicitBad.projectIds.length} created=${cgoExplicitBad.createdCount}`
  );

  const nonExplicitOk = await projectService.assignOfficer({
    userId: users.fo_x.userId,
    projectIds: nonProjectIds,
    actorId: adminId,
    remarks: `iso fo explicit ${stamp}`,
  });
  const nonExplicitUnitCount = await activeAssignmentCount(users.fo_x.userId);
  assert(
    "assignOfficer explicit: normal FO + non-CGO projects assigns",
    nonExplicitOk.projectIds.length === nonProjectIds.length &&
      nonExplicitUnitCount > 0,
    `projects=${nonExplicitOk.projectIds.length} units=${nonExplicitUnitCount}`
  );

  const nonExplicitBad = await projectService.assignOfficer({
    userId: users.fo.userId,
    projectIds: cgoProjectIds,
    actorId: adminId,
    remarks: `iso fo rejects cgo ${stamp}`,
  });
  assert(
    "assignOfficer explicit: normal FO + CGO projects filtered out",
    nonExplicitBad.projectIds.length === 0 && nonExplicitBad.createdCount === 0,
    `projects=${nonExplicitBad.projectIds.length} created=${nonExplicitBad.createdCount}`
  );

  const cgoXAssigns = await assignmentUnitProjectCgoIds(users.cgoFO_x.userId);
  assert(
    "CGO FO explicit assignments are all cgoId not null",
    cgoXAssigns.length === expectedCgoUnitCount &&
      cgoXAssigns.every((a) => a.cgoId != null),
    `n=${cgoXAssigns.length} nulls=${cgoXAssigns.filter((a) => a.cgoId == null).length}`
  );

  const foXAssigns = await assignmentUnitProjectCgoIds(users.fo_x.userId);
  assert(
    "normal FO explicit assignments are all cgoId null",
    foXAssigns.length > 0 && foXAssigns.every((a) => a.cgoId == null),
    `n=${foXAssigns.length} nonNull=${foXAssigns.filter((a) => a.cgoId != null).length}`
  );

  // ---- removeFieldOfficerAssignmentsForProject ----
  const removeTarget = cgoProjectIds[0];
  const beforeRemove = await db.userProjects.count({
    where: {
      isActive: true,
      projectId: {
        [Op.in]: cgoUnits
          .filter((u) => u.projectId === removeTarget)
          .map((u) => u.unitId),
      },
    },
  });
  const removeResult = await projectService.removeFieldOfficerAssignmentsForProject(
    removeTarget
  );
  const afterRemove = await db.userProjects.count({
    where: {
      isActive: true,
      projectId: {
        [Op.in]: cgoUnits
          .filter((u) => u.projectId === removeTarget)
          .map((u) => u.unitId),
      },
    },
  });
  assert(
    "removeFieldOfficerAssignmentsForProject clears FO/CGO-FO on project units",
    beforeRemove > 0 &&
      removeResult.deactivatedCount >= beforeRemove &&
      afterRemove === 0,
    `before=${beforeRemove} deactivated=${removeResult.deactivatedCount} after=${afterRemove}`
  );

  // ---- assignOfficer auto-scope ----
  // Note: do not re-assign the same userId onto soft-deleted (userId,unitId)
  // rows — unique constraint blocks INSERT. Use a fresh CGO FO for auto-scope.
  const cgoAuto = await projectService.assignOfficer({
    userId: users.cgoFO_auto.userId,
    actorId: users.cgoSO.userId,
    remarks: `iso cgo auto ${stamp}`,
  });
  const cgoAutoCount = await activeAssignmentCount(users.cgoFO_auto.userId);
  assert(
    "assignOfficer auto-scope: CGO SO → CGO FO assigns all district CGO units",
    !cgoAuto.skipped && cgoAutoCount === expectedCgoUnitCount,
    `skipped=${!!cgoAuto.skipped} created=${cgoAuto.createdCount} assigned=${cgoAutoCount} expected=${expectedCgoUnitCount}`
  );
  const cgoAutoAssigns = await assignmentUnitProjectCgoIds(users.cgoFO_auto.userId);
  assert(
    "CGO FO auto-scope: no non-CGO unit overlap",
    cgoAutoAssigns.every((a) => a.cgoId != null),
    `nullCgo=${cgoAutoAssigns.filter((a) => a.cgoId == null).length}`
  );

  const foAuto = await projectService.assignOfficer({
    userId: users.fo_auto.userId,
    actorId: users.so.userId,
    remarks: `iso fo auto ${stamp}`,
  });
  const foAutoCount = await activeAssignmentCount(users.fo_auto.userId);
  assert(
    "assignOfficer auto-scope: SO → FO assigns all district non-CGO units",
    !foAuto.skipped && foAutoCount === expectedNonUnitCount,
    `skipped=${!!foAuto.skipped} created=${foAuto.createdCount} assigned=${foAutoCount} expected=${expectedNonUnitCount}`
  );
  const foAutoAssigns = await assignmentUnitProjectCgoIds(users.fo_auto.userId);
  assert(
    "normal FO auto-scope: no CGO unit overlap",
    foAutoAssigns.every((a) => a.cgoId == null),
    `nonNullCgo=${foAutoAssigns.filter((a) => a.cgoId != null).length}`
  );

  // ---- getProjectListByRole isolation ----
  const cgoListIds = await listProjectIdsByRole(users.cgoFO_auto.userId);
  const cgoListMap = await projectCgoMap(cgoListIds);
  const cgoListHasNull = [...cgoListMap.values()].some((v) => v == null);
  const cgoListOtherCgo = [...cgoListMap.values()].some(
    (v) => v != null && v !== CGO.cgoId
  );
  assert(
    "getProjectListByRole: CGO FO only sees own cgoId projects",
    cgoListIds.length > 0 && !cgoListHasNull && !cgoListOtherCgo,
    `n=${cgoListIds.length} null=${cgoListHasNull} otherCgo=${cgoListOtherCgo}`
  );

  const foListIds = await listProjectIdsByRole(users.fo_auto.userId);
  const foListMap = await projectCgoMap(foListIds);
  const foListHasCgo = [...foListMap.values()].some((v) => v != null);
  assert(
    "getProjectListByRole: normal FO only sees cgoId-null projects",
    foListIds.length > 0 && !foListHasCgo,
    `n=${foListIds.length} hasCgo=${foListHasCgo}`
  );

  const overlap = cgoListIds.filter((id) => foListIds.includes(id));
  assert(
    "getProjectListByRole: no CGO/normal list overlap",
    overlap.length === 0,
    `overlap=${overlap.length}`
  );

  // cgoFieldOfficerAssigned filter on list (admin actor, no role scope — filter district)
  const listCgoAssigned = await projectService.getProjectListByRole(
    "",
    1,
    50,
    "false",
    null,
    CGO.stateId,
    CGO.districtId,
    CGO.cgoId,
    null,
    null,
    "true",
    null,
    "false",
    null,
    null,
    "1",
    "false",
    adminId,
    "false",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    "true",
    "true"
  );
  const listCgoUnassigned = await projectService.getProjectListByRole(
    "",
    1,
    50,
    "false",
    null,
    CGO.stateId,
    CGO.districtId,
    CGO.cgoId,
    null,
    null,
    "true",
    null,
    "false",
    null,
    null,
    "0",
    "false",
    adminId,
    "false",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    "true",
    "true"
  );
  assert(
    "getProjectListByRole cgoFieldOfficerAssigned=1 returns CGO projects",
    (listCgoAssigned.data || []).some((id) => cgoProjectIds.includes(id)),
    `n=${(listCgoAssigned.data || []).length}`
  );
  assert(
    "getProjectListByRole cgoFieldOfficerAssigned=0 excludes fully-assigned CGO projects",
    !(listCgoUnassigned.data || []).some((id) => cgoProjectIds.includes(id)),
    `n=${(listCgoUnassigned.data || []).length}`
  );

  // ---- getAssignableUnitsForProject ----
  const unitsAll = await projectService.getAssignableUnitsForProject(
    cgoProjectIds[0],
    { page: 1, size: 50 }
  );
  const unitsCgoFoYes = await projectService.getAssignableUnitsForProject(
    cgoProjectIds[0],
    { cgoFieldOfficerAssigned: true, page: 1, size: 50 }
  );
  const unitsCgoFoNo = await projectService.getAssignableUnitsForProject(
    cgoProjectIds[0],
    { cgoFieldOfficerAssigned: false, page: 1, size: 50 }
  );
  assert(
    "getAssignableUnitsForProject returns cgoFieldOfficer on units",
    (unitsAll.data || []).every(
      (u) =>
        typeof u.cgoFieldOfficerAssigned === "boolean" &&
        ("cgoFieldOfficer" in u || u.cgoFieldOfficer === null)
    ),
    `sample=${JSON.stringify((unitsAll.data || [])[0] || {}).slice(0, 200)}`
  );
  assert(
    "getAssignableUnitsForProject cgoFieldOfficerAssigned=true filters",
    unitsCgoFoYes.pagination.total >= 1 &&
      (unitsCgoFoYes.data || []).every((u) => u.cgoFieldOfficerAssigned === true),
    `total=${unitsCgoFoYes.pagination.total}`
  );
  assert(
    "getAssignableUnitsForProject cgoFieldOfficerAssigned=false filters",
    unitsCgoFoNo.pagination.total === 0,
    `total=${unitsCgoFoNo.pagination.total}`
  );

  // ---- getAllUsers officer counts vs auto-scope ----
  const search = `T${stamp}`;
  const cgoFoStats = await findOfficerInGetAllUsers(
    adminId,
    search,
    users.cgoFO_auto.userId
  );
  const foStats = await findOfficerInGetAllUsers(
    adminId,
    search,
    users.fo_auto.userId
  );

  assert(
    "getAllUsers includes CGO FO with officer=true",
    !!cgoFoStats && cgoFoStats.roleName === ROLE_NAMES.CGO_FO,
    cgoFoStats
      ? `assigned=${cgoFoStats.totalAssignedUnits} assignable=${cgoFoStats.totalAssignableUnits}`
      : "missing"
  );
  assert(
    "getAllUsers CGO FO counts match auto-scope unit totals",
    cgoFoStats &&
      cgoFoStats.totalAssignableUnits === expectedCgoUnitCount &&
      cgoFoStats.totalAssignedUnits === expectedCgoUnitCount &&
      cgoFoStats.totalUnassignedUnits === 0,
    cgoFoStats
      ? `assigned=${cgoFoStats.totalAssignedUnits} assignable=${cgoFoStats.totalAssignableUnits} unassigned=${cgoFoStats.totalUnassignedUnits}`
      : "missing"
  );
  assert(
    "getAllUsers normal FO counts match auto-scope unit totals",
    foStats &&
      foStats.totalAssignableUnits === expectedNonUnitCount &&
      foStats.totalAssignedUnits === expectedNonUnitCount &&
      foStats.totalUnassignedUnits === 0,
    foStats
      ? `assigned=${foStats.totalAssignedUnits} assignable=${foStats.totalAssignableUnits} unassigned=${foStats.totalUnassignedUnits}`
      : "missing"
  );

  // ---- createUser auto-assign via mapped SO / CGO SO ----
  const cgoFoCreate = await createOfficer(users.cgoSO.userId, {
    firstName: "IsoCgoCreate",
    lastName: `T${stamp}`,
    username: `iso_cgo_crt_${stamp}`,
    phoneNumber: phone(),
    password,
    roleId: roleId[ROLE_NAMES.CGO_FO],
    stateId: CGO.stateId,
    districtId: CGO.districtId,
    cgoId: CGO.cgoId,
  });
  const cgoCreateAssigned = await activeAssignmentCount(cgoFoCreate.Id);
  const cgoCreateAssigns = await assignmentUnitProjectCgoIds(cgoFoCreate.Id);
  assert(
    "createUser (CGO SO actor): CGO FO auto-assigns all assignable CGO units",
    cgoCreateAssigned === expectedCgoUnitCount &&
      cgoCreateAssigns.every((a) => a.cgoId != null),
    `assigned=${cgoCreateAssigned} expected=${expectedCgoUnitCount}`
  );

  const foCreate = await createOfficer(users.so.userId, {
    firstName: "IsoFoCreate",
    lastName: `T${stamp}`,
    username: `iso_fo_crt_${stamp}`,
    phoneNumber: phone(),
    password,
    roleId: roleId[ROLE_NAMES.FO],
    stateId: NON.stateId,
    districtId: NON.districtId,
    cgoId: null,
  });
  const foCreateAssigned = await activeAssignmentCount(foCreate.Id);
  const foCreateAssigns = await assignmentUnitProjectCgoIds(foCreate.Id);
  assert(
    "createUser (SO actor): FO auto-assigns all assignable non-CGO units",
    foCreateAssigned === expectedNonUnitCount &&
      foCreateAssigns.every((a) => a.cgoId == null),
    `assigned=${foCreateAssigned} expected=${expectedNonUnitCount}`
  );

  // Cross-check: CGO create-user assignee not on non-CGO list and vice versa
  const cgoCreateList = await listProjectIdsByRole(cgoFoCreate.Id);
  const foCreateList = await listProjectIdsByRole(foCreate.Id);
  assert(
    "createUser assignees: listing sets still disjoint",
    cgoCreateList.filter((id) => foCreateList.includes(id)).length === 0,
    `cgoList=${cgoCreateList.length} foList=${foCreateList.length}`
  );

  // ---- summary ----
  const failed = results.filter((r) => !r.ok);
  const passed = results.filter((r) => r.ok);
  console.log("\n=== SUMMARY ===");
  console.log(`PASS: ${passed.length}`);
  console.log(`FAIL: ${failed.length}`);
  if (failed.length) {
    console.log("Failed cases:");
    for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`);
  }
  console.log("\nUsers created (keep for inspection):");
  for (const [k, u] of Object.entries(users)) {
    console.log(`  ${k}: ${u.userId}`);
  }
  console.log(`  cgoFoCreate: ${cgoFoCreate.Id}`);
  console.log(`  foCreate: ${foCreate.Id}`);

  await db.sequelize.close();
  process.exit(failed.length ? 1 : 0);
})().catch(async (e) => {
  console.error("\nFATAL:", e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
