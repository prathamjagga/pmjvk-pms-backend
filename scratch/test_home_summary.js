const path = require("path");
const projectModelsPath = "c:/pmjvk-pms-backend/models";
const db = require(projectModelsPath);

const getTopStatesByCompletedOrm = async () => {
  const rows = await db.projects.findAll({
    attributes: [
      [db.Sequelize.col("district->state.Id"), "stateId"],
      [db.Sequelize.col("district->state.name"), "stateName"],
      [db.Sequelize.fn("COUNT", db.Sequelize.col("projects.Id")), "totalProjects"],
      [
        db.Sequelize.fn(
          "SUM",
          db.Sequelize.literal("CASE WHEN status = 'Completed' THEN 1 ELSE 0 END")
        ),
        "completedProjects"
      ]
    ],
    include: [
      {
        model: db.districts,
        as: "district",
        attributes: [],
        required: true,
        include: [
          {
            model: db.states,
            as: "state",
            attributes: [],
            required: true
          }
        ]
      }
    ],
    group: ["district->state.Id", "district->state.name"],
    order: [[db.Sequelize.literal('"completedProjects"'), "DESC"]],
    raw: true
  });

  return rows.map((row, i) => ({
    rank: i + 1,
    stateId: row.stateId,
    stateName: row.stateName || "Unknown",
    totalProjects: parseInt(row.totalProjects, 10) || 0,
    completedProjects: parseInt(row.completedProjects, 10) || 0,
  }));
};

const getProjectTypeStateSummaryOrm = async () => {
  const rows = await db.projects.findAll({
    attributes: [
      [db.Sequelize.col("projectType.name"), "projectType"],
      [db.Sequelize.col("district->state.name"), "state"],
      [db.Sequelize.fn("COUNT", db.Sequelize.col("projects.Id")), "totalProjects"],
      [
        db.Sequelize.fn(
          "SUM",
          db.Sequelize.literal("CASE WHEN status IN ('Complete', 'Completed') THEN 1 ELSE 0 END")
        ),
        "completed"
      ],
      [
        db.Sequelize.fn(
          "SUM",
          db.Sequelize.literal("CASE WHEN status IN ('Complete', 'Completed') THEN 0 ELSE 1 END")
        ),
        "ongoing"
      ],
      [
        db.Sequelize.fn("COALESCE", db.Sequelize.fn("SUM", db.Sequelize.col("financialDetails.totalProjectCost")), 0),
        "amount"
      ]
    ],
    include: [
      {
        model: db.projectTypes,
        as: "projectType",
        attributes: [],
        required: true
      },
      {
        model: db.districts,
        as: "district",
        attributes: [],
        required: true,
        include: [
          {
            model: db.states,
            as: "state",
            attributes: [],
            required: true
          }
        ]
      },
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: [],
        required: true
      }
    ],
    group: ["projectType.name", "district->state.name"],
    order: [
      [db.Sequelize.col("projectType.name"), "ASC"],
      [db.Sequelize.col("district->state.name"), "ASC"]
    ],
    raw: true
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
      amount: parseFloat(row.amount) || 0,
    });
  }

  return Object.entries(grouped).map(([projectType, data]) => ({
    [projectType]: data,
  }));
};

async function main() {
  console.log("Fetching top states...");
  const states = await getTopStatesByCompletedOrm();
  console.log("States fetched:", states.length, states.slice(0, 2));

  console.log("Fetching raw project type state summary...");
  const rawQuery = `SELECT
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
  const rawRows = await db.sequelize.query(rawQuery, { type: db.Sequelize.QueryTypes.SELECT });
  console.log("Raw rows count:", rawRows.length);

  console.log("Fetching ORM project type state summary...");
  const summary = await getProjectTypeStateSummaryOrm();
  console.log("Summary fetched:", summary.length);

  process.exit(0);
}

main().catch(console.error);
