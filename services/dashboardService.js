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
   Project type -> state wise summary
───────────────────────────────────────────── */
const getProjectTypeStateSummary = async () => {
  const query = `SELECT
       pt.name AS "projectType",
       s.name  AS "state",
       COUNT(p."Id") AS "totalProjects",
       SUM(CASE WHEN p.status IN ('Complete', 'Completed') THEN 1 ELSE 0 END) AS "completed",
       SUM(CASE WHEN p.status IN ('Complete', 'Completed') THEN 0 ELSE 1 END) AS "ongoing",
       COALESCE(SUM(pfd."totalProjectCost"), 0) AS "amount"
     FROM projects p
     JOIN "projectTypes" pt ON pt."Id" = p."projectTypeId"
     JOIN districts d ON d."Id" = p."districtId"
     JOIN states s ON s."Id" = d."stateId"
     JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
     GROUP BY pt.name, s.name
     ORDER BY pt.name ASC, s.name ASC`;

  const rows = await db.sequelize.query(query, {
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const grouped = {};

  for (const row of rows) {
    const projectType = row.projectType;
    if (!grouped[projectType]) {
      grouped[projectType] = {
        total_projects: 0,
        state_wise_data: [],
      };
    }

    const total = parseInt(row.totalProjects, 10) || 0;
    const completed = parseInt(row.completed, 10) || 0;
    const ongoing = parseInt(row.ongoing, 10) || 0;

    grouped[projectType].total_projects += total;
    grouped[projectType].state_wise_data.push({
      state: row.state,
      total,
      completed,
      ongoing,
      amount: row.amount ?? 0,
    });
  }

  return Object.entries(grouped).map(([projectType, data]) => ({
    [projectType]: data,
  }));
};

/* ─────────────────────────────────────────────
   Homepage data summary
───────────────────────────────────────────── */
const getHomepageData = async () => {
  const [
    totalProjectsSanctioned,
    totalDistrictsCovered,
    statesCoveredRow,
    totalCentralRelease,
    totalStateRelease,
  ] = await Promise.all([
    db.projects.count({
      include: [
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
          attributes: [],
          required: true,
          where: {
            totalProjectCost: {
              [Sequelize.Op.ne]: null,
            },
          },
        },
      ],
      distinct: true,
      col: "Id",
    }),
    db.projects.count({
      distinct: true,
      col: "districtId",
    }),
    db.projects.findOne({
      attributes: [
        [
          Sequelize.fn(
            "COUNT",
            Sequelize.fn("DISTINCT", Sequelize.col("district.stateId"))
          ),
          "totalStatesCovered",
        ],
      ],
      include: [
        {
          model: db.districts,
          as: "district",
          attributes: [],
          required: true,
        },
      ],
      raw: true,
    }),
    db.projectFinancialDetails.sum("total_central_release"),
    db.projectFinancialDetails.sum("total_state_release"),
  ]);

  return {
    totalProjectsSanctioned: totalProjectsSanctioned || 0,
    totalBeneficiaries: null,
    totalDistrictsCovered: totalDistrictsCovered || 0,
    totalStatesCovered:
      parseInt(statesCoveredRow?.totalStatesCovered, 10) || 0,
    totalFundsReleased:
      (totalCentralRelease ?? 0) + (totalStateRelease ?? 0),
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

  const delayedProjects = await db.projects.count({
    where: {
      status: "Not Incomplete",
      expectedCompletionDate: {
        [db.Sequelize.Op.lt]: db.Sequelize.literal("CURRENT_DATE"),
      },
    },
  });

  statusCounts.delayed = delayedProjects;

  return { totalProjects, statusCounts };
};

/* ─────────────────────────────────────────────
   2. Top 10 states by completed project count
   projects → districts → states
───────────────────────────────────────────── */
const getTopStatesByCompleted = async () => {
  const query = `SELECT
       s."Id"        AS "stateId",
       s.name        AS "stateName",
       COUNT(p."Id") AS "totalProjects",
       SUM(CASE WHEN p.status = 'Completed' THEN 1 ELSE 0 END) AS "completedProjects"
     FROM projects p
     INNER JOIN districts d ON p."districtId" = d."Id"
     INNER JOIN states s    ON d."stateId"    = s."Id"
     GROUP BY s."Id", s.name
     HAVING COUNT(p."Id") > 0
     ORDER BY "completedProjects" DESC`;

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

module.exports = {
  getDashboard,
  getFinancialSummary,
  getProjectTypeStateSummary,
  getHomepageData,
};
