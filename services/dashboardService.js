"use strict";
const db = require("../models");
const { Sequelize } = require("sequelize");

/**
 * Single dashboard query — runs 3 parallel DB calls:
 *  1. Total project count + status breakdown
 *  2. Top 10 states by number of completed projects
 *  3. Sector-wise project distribution
 */
const getDashboard = async () => {
  const [statusData, stateWise, sectorData] = await Promise.all([
    getStatusCounts(),
    getTopStatesByCompleted(),
    getSectorDistribution(),
  ]);

  return { ...statusData, stateWise, sectorDistribution: sectorData };
};

/* ─────────────────────────────────────────────
   Financial summary (project + financial totals)
───────────────────────────────────────────── */
const getFinancialSummary = async () => {
  const [totalProjects, totalProjectCost, totalCentralShare, totalStateShare] =
    await Promise.all([
      db.projects.count(),
      db.projectFinancialDetails.sum("totalProjectCost"),
      db.projectFinancialDetails.sum("centralSupport"),
      db.projectFinancialDetails.sum("stateSupport"),
    ]);

  return {
    totalProjects: totalProjects || 0,
    totalProjectCost: totalProjectCost ?? 0,
    totalCentralShare: totalCentralShare ?? 0,
    totalStateShare: totalStateShare ?? 0,
  };
};

/* ─────────────────────────────────────────────
   1. Total projects + count per status
───────────────────────────────────────────── */
const getStatusCounts = async () => {
  const totalProjects = await db.projects.count();
  const statusRows = await db.projects.findAll({
    attributes: [
      "status",
      [Sequelize.fn("COUNT", Sequelize.col("Id")), "count"],
    ],
    group: ["status"],
    raw: true,
  });

  const statusCounts = statusRows.reduce((acc, row) => {
    acc[row.status || "Unspecified"] = parseInt(row.count, 10) || 0;
    return acc;
  }, {});

  return { totalProjects, statusCounts };
};

/* ─────────────────────────────────────────────
   2. Top 10 states by completed project count
   projects → districts → states
───────────────────────────────────────────── */
const getTopStatesByCompleted = async () => {
  const isPg = db.sequelize.getDialect() === "postgres";

  const query = isPg
    ? `SELECT
         s."Id"        AS "stateId",
         s.name        AS "stateName",
         COUNT(p."Id") AS "totalProjects",
         SUM(CASE WHEN p.status = 'Completed' THEN 1 ELSE 0 END) AS "completedProjects"
       FROM projects p
       INNER JOIN districts d ON p."districtId" = d."Id"
       INNER JOIN states s    ON d."stateId"    = s."Id"
       GROUP BY s."Id", s.name
       HAVING COUNT(p."Id") > 0
       ORDER BY "completedProjects" DESC`
    : `SELECT
         s.Id        AS stateId,
         s.name      AS stateName,
         COUNT(p.Id) AS totalProjects,
         SUM(CASE WHEN p.status = 'Completed' THEN 1 ELSE 0 END) AS completedProjects
       FROM projects p
       INNER JOIN districts d ON p.districtId = d.Id
       INNER JOIN states s    ON d.stateId    = s.Id
       GROUP BY s.Id, s.name
       HAVING COUNT(p.Id) > 0
       ORDER BY completedProjects DESC
       LIMIT 10`;

  const rows = await db.sequelize.query(query, {
    type: db.Sequelize.QueryTypes.SELECT,
  });

  return rows.map((row, i) => ({
    rank: i + 1,
    stateId: row.stateId,
    stateName: row.stateName || "Unknown",
    totalProjects: parseInt(row.totalProjects, 10) || 0,
    completedProjects: parseInt(row.completedProjects, 10) || 0,
  }));
};

/* ─────────────────────────────────────────────
   3. Sector-wise project distribution
───────────────────────────────────────────── */
const getSectorDistribution = async () => {
  const totalProjects = await db.projects.count();

  const allSectors = await db.sectors.findAll({
    attributes: ["Id", "name"],
    order: [["name", "ASC"]],
    raw: true,
  });

  const sectorRows = await db.projects.findAll({
    attributes: [
      "sectorId",
      [Sequelize.fn("COUNT", Sequelize.col("projects.Id")), "count"],
    ],
    include: [
      { model: db.sectors, as: "sector", attributes: [], required: false },
    ],
    group: ["projects.sectorId", "sector.Id"],
    raw: true,
  });

  const countBySectorId = sectorRows.reduce((acc, row) => {
    acc[row.sectorId] = parseInt(row.count, 10) || 0;
    return acc;
  }, {});

  return allSectors.map((s) => {
    const count = countBySectorId[s.Id] ?? 0;
    const percentage =
      totalProjects > 0
        ? Math.round((count / totalProjects) * 10000) / 100
        : 0;
    return { sectorId: s.Id, name: s.name, count, percentage };
  });
};

module.exports = { getDashboard, getFinancialSummary };
