require("dotenv").config();
const db = require("../models");

(async () => {
  try {
    const summary = await db.sequelize.query(
      `
      SELECT
        COUNT(*)::int AS "unitCountWithDupes",
        COALESCE(SUM(c.fo_count), 0)::int AS "totalActiveFoAssignmentsOnDupUnits",
        COALESCE(SUM(c.fo_count - 1), 0)::int AS "extraBeyondOne"
      FROM (
        SELECT up."projectId" AS unit_id, COUNT(*)::int AS fo_count
        FROM "userProjects" up
        INNER JOIN "users" u ON u."Id" = up."userId"
        INNER JOIN "roles" r ON r."Id" = u."roleId"
        WHERE up."isActive" = true
          AND r."name" = 'Field Officer'
        GROUP BY up."projectId"
        HAVING COUNT(*) > 1
      ) c
    `,
      { type: db.Sequelize.QueryTypes.SELECT }
    );

    const rows = await db.sequelize.query(
      `
      SELECT
        up."projectId" AS "unitId",
        pud."unitCode",
        pud."titleOrProjectName",
        pud."projectId" AS "parentProjectId",
        p."projectUniqueId",
        p."projectName",
        COUNT(*)::int AS "activeFoCount",
        ARRAY_AGG(up."userId" ORDER BY up."createdAt") AS "foUserIds",
        ARRAY_AGG(up."Id" ORDER BY up."createdAt") AS "assignmentIds",
        ARRAY_AGG(up."createdAt" ORDER BY up."createdAt") AS "assignedAts"
      FROM "userProjects" up
      INNER JOIN "users" u ON u."Id" = up."userId"
      INNER JOIN "roles" r ON r."Id" = u."roleId"
      LEFT JOIN "projectUnitDetails" pud ON pud."Id" = up."projectId"
      LEFT JOIN "projects" p ON p."Id" = pud."projectId"
      WHERE up."isActive" = true
        AND r."name" = 'Field Officer'
      GROUP BY
        up."projectId",
        pud."unitCode",
        pud."titleOrProjectName",
        pud."projectId",
        p."projectUniqueId",
        p."projectName"
      HAVING COUNT(*) > 1
      ORDER BY COUNT(*) DESC, up."projectId"
      LIMIT 50
    `,
      { type: db.Sequelize.QueryTypes.SELECT }
    );

    console.log(
      JSON.stringify(
        { summary: summary[0], sampleCount: rows.length, samples: rows },
        null,
        2
      )
    );
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await db.sequelize.close();
  }
})();
