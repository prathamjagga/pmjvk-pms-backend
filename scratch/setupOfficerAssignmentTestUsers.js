require("dotenv").config();

/**
 * One-off helper: create sample officers via userService.createUser and
 * print real IDs for manual curl testing of assign-officer flow.
 *
 * Usage: node scripts/setupOfficerAssignmentTestUsers.js
 */
const { Op } = require("sequelize");
const db = require("../models");
const userService = require("../services/userService");

const FIELD_OFFICER = "Field Officer";
const DISTRICT_OFFICER = "District Officer";
const STATE_OFFICER = "State Officer";
const ADMIN_NAMES = ["Admin", "Ministry Admin"];

const stamp = `${Date.now()}`.slice(-6);
const uniquePhone = () =>
  `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

const run = async () => {
  const roles = await db.roles.findAll({
    where: {
      name: {
        [Op.in]: [
          FIELD_OFFICER,
          DISTRICT_OFFICER,
          STATE_OFFICER,
          ...ADMIN_NAMES,
        ],
      },
    },
    attributes: ["Id", "name"],
  });
  const roleByName = Object.fromEntries(roles.map((r) => [r.name, r.Id]));

  if (!roleByName[FIELD_OFFICER] || !roleByName[DISTRICT_OFFICER] || !roleByName[STATE_OFFICER]) {
    throw new Error("Missing officer roles in DB");
  }

  const adminRoleIds = ADMIN_NAMES.map((n) => roleByName[n]).filter(Boolean);
  const actor = await db.users.findOne({
    where: {
      isActive: true,
      roleId: { [Op.in]: adminRoleIds.length ? adminRoleIds : ["__none__"] },
    },
    attributes: ["Id", "roleId", "stateId", "districtId"],
    order: [["createdAt", "ASC"]],
  });
  if (!actor) {
    throw new Error("No Admin/Ministry Admin user found to act as actorId");
  }

  // Pick a district that has multiple assignable Nigrani units across 2+ projects
  const [geoRow] = await db.sequelize.query(
    `
    SELECT
      p."stateId" AS "stateId",
      p."districtId" AS "districtId",
      s.name AS "stateName",
      d.name AS "districtName",
      COUNT(DISTINCT p."Id")::int AS "projectCount",
      COUNT(pud."Id")::int AS "unitCount"
    FROM "projectUnitDetails" pud
    INNER JOIN projects p ON p."Id" = pud."projectId"
    LEFT JOIN states s ON s."Id" = p."stateId"
    LEFT JOIN districts d ON d."Id" = p."districtId"
    WHERE COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND (p."typeString" IS NULL OR p."typeString" NOT ILIKE 'central%')
      AND p."stateId" IS NOT NULL
      AND p."districtId" IS NOT NULL
    GROUP BY p."stateId", p."districtId", s.name, d.name
    HAVING COUNT(DISTINCT p."Id") >= 2 AND COUNT(pud."Id") >= 4
    ORDER BY COUNT(pud."Id") DESC
    LIMIT 1
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );

  if (!geoRow) {
    throw new Error("No district found with enough assignable Nigrani units");
  }

  const { stateId, districtId, stateName, districtName } = geoRow;

  const projects = await db.sequelize.query(
    `
    SELECT
      p."Id" AS "projectId",
      p."projectUniqueId",
      p."projectName",
      COUNT(pud."Id")::int AS "unitCount"
    FROM projects p
    INNER JOIN "projectUnitDetails" pud ON pud."projectId" = p."Id"
    WHERE p."stateId" = :stateId
      AND p."districtId" = :districtId
      AND (p."isDeleted" IS NULL OR p."isDeleted" = 0)
      AND (p."typeString" IS NULL OR p."typeString" NOT ILIKE 'central%')
      AND COALESCE(pud."isNigrani", 0) = 1
      AND (pud."isDeleted" IS NULL OR pud."isDeleted" = 0)
      AND (pud."droppedUnit" IS NULL OR pud."droppedUnit" <= 0)
    GROUP BY p."Id", p."projectUniqueId", p."projectName"
    HAVING COUNT(pud."Id") >= 2
    ORDER BY COUNT(pud."Id") DESC
    LIMIT 3
    `,
    {
      replacements: { stateId, districtId },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );

  if (projects.length < 2) {
    throw new Error("Need at least 2 projects with 2+ assignable units");
  }

  const projectIds = projects.map((p) => p.projectId);
  const units = await db.projectUnitDetails.findAll({
    where: {
      projectId: { [Op.in]: projectIds },
      isNigrani: 1,
      [Op.and]: [
        { [Op.or]: [{ droppedUnit: null }, { droppedUnit: { [Op.lte]: 0 } }] },
        { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
      ],
    },
    attributes: ["Id", "projectId", "unitCode", "titleOrProjectName"],
    order: [
      ["projectId", "ASC"],
      ["unitCode", "ASC"],
    ],
  });

  const unitsByProject = {};
  for (const u of units) {
    if (!unitsByProject[u.projectId]) unitsByProject[u.projectId] = [];
    unitsByProject[u.projectId].push({
      Id: u.Id,
      unitCode: u.unitCode,
      titleOrProjectName: u.titleOrProjectName,
    });
  }

  const password = `TestAsgn#${stamp}`;

  const specs = [
    {
      key: "foExplicit",
      roleId: roleByName[FIELD_OFFICER],
      roleName: FIELD_OFFICER,
      firstName: "TestFO",
      lastName: `Expl${stamp}`,
      phoneNumber: uniquePhone(),
      username: `testfo_expl_${stamp}`,
    },
    {
      key: "foMap",
      roleId: roleByName[FIELD_OFFICER],
      roleName: FIELD_OFFICER,
      firstName: "TestFO",
      lastName: `Map${stamp}`,
      phoneNumber: uniquePhone(),
      username: `testfo_map_${stamp}`,
    },
    {
      key: "foAutoScope",
      roleId: roleByName[FIELD_OFFICER],
      roleName: FIELD_OFFICER,
      firstName: "TestFO",
      lastName: `Auto${stamp}`,
      phoneNumber: uniquePhone(),
      username: `testfo_auto_${stamp}`,
    },
    {
      key: "doCreate",
      roleId: roleByName[DISTRICT_OFFICER],
      roleName: DISTRICT_OFFICER,
      firstName: "TestDO",
      lastName: `Crt${stamp}`,
      phoneNumber: uniquePhone(),
      username: `testdo_crt_${stamp}`,
    },
    {
      key: "soCreate",
      roleId: roleByName[STATE_OFFICER],
      roleName: STATE_OFFICER,
      firstName: "TestSO",
      lastName: `Crt${stamp}`,
      phoneNumber: uniquePhone(),
      username: `testso_crt_${stamp}`,
    },
    {
      key: "foCreateApi",
      roleId: roleByName[FIELD_OFFICER],
      roleName: FIELD_OFFICER,
      firstName: "TestFO",
      lastName: `Api${stamp}`,
      phoneNumber: uniquePhone(),
      username: `testfo_api_${stamp}`,
      // created via HTTP curl later to verify create-user → assignOfficer trigger
      skipCreate: true,
    },
  ];

  const created = {};
  for (const spec of specs) {
    if (spec.skipCreate) {
      created[spec.key] = {
        skippedCreate: true,
        roleId: spec.roleId,
        roleName: spec.roleName,
        firstName: spec.firstName,
        lastName: spec.lastName,
        phoneNumber: spec.phoneNumber,
        username: spec.username,
        password,
        stateId,
        districtId,
      };
      continue;
    }

    const user = await userService.createUser(
      {
        firstName: spec.firstName,
        lastName: spec.lastName,
        phoneNumber: spec.phoneNumber,
        password,
        roleId: spec.roleId,
        stateId,
        districtId,
        username: spec.username,
        email: `${spec.username}@example.com`,
      },
      actor.Id
    );

    const assignmentCount = await db.userProjects.count({
      where: { userId: user.Id, isActive: true },
    });

    created[spec.key] = {
      userId: user.Id,
      roleId: spec.roleId,
      roleName: spec.roleName,
      firstName: user.firstName,
      lastName: user.lastName,
      phoneNumber: spec.phoneNumber,
      username: spec.username,
      password,
      stateId,
      districtId,
      activeAssignmentsAfterCreate: assignmentCount,
    };
  }

  const p1 = projects[0].projectId;
  const p2 = projects[1].projectId;
  const p1Units = unitsByProject[p1] || [];
  const p2Units = unitsByProject[p2] || [];

  const out = {
    actorId: actor.Id,
    geo: { stateId, districtId, stateName, districtName },
    roles: {
      fieldOfficer: roleByName[FIELD_OFFICER],
      districtOfficer: roleByName[DISTRICT_OFFICER],
      stateOfficer: roleByName[STATE_OFFICER],
    },
    projects,
    unitsByProject,
    sample: {
      projectId1: p1,
      projectId2: p2,
      unitIdsProject1: p1Units.slice(0, 2).map((u) => u.Id),
      unitIdsProject2AllEligibleHint: p2Units.map((u) => u.Id),
      projectsToUnits: {
        [p1]: p1Units.slice(0, 2).map((u) => u.Id),
      },
    },
    users: created,
  };

  const outPath = require("path").join(
    __dirname,
    "officer-assignment-test-fixture.json"
  );
  require("fs").writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(`Wrote ${outPath}`);
  console.log(
    JSON.stringify(
      {
        actorId: out.actorId,
        geo: out.geo,
        roles: out.roles,
        projects: out.projects.map((p) => ({
          projectId: p.projectId,
          projectUniqueId: p.projectUniqueId,
          projectName: p.projectName,
          unitCount: p.unitCount,
        })),
        sample: out.sample,
        users: out.users,
        unitSample: Object.fromEntries(
          Object.entries(out.unitsByProject).map(([k, v]) => [k, v.slice(0, 4)])
        ),
      },
      null,
      2
    )
  );
};

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await db.sequelize.close();
    } catch {
      /* ignore */
    }
    process.exit();
  });
