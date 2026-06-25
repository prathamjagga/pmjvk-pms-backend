const path = require("path");
const projectModelsPath = "c:/pmjvk-pms-backend/models";
const db = require(projectModelsPath);

const getSectorDistributionRaw = async () => {
  const totalProjects = await db.projects.count();

  const query = `
    WITH ucl_agg AS (
      SELECT
        ucl.id       AS legacy_id,
        ucl.project_id,
        ucl.disct_code,
        MIN(so.id)          AS sector_old_id,
        MIN(so.sector_name) AS sector_name,
        SUM(ucl.total_cost) AS total_cost
      FROM pmjvk_uc_legacy ucl
      LEFT JOIN sectors_old so ON so.id = ucl.msdp_sector_id
      WHERE ucl.ref_status_id = 1
        AND ucl.is_deleted = 0
      GROUP BY ucl.id, ucl.project_id, ucl.disct_code
    )
    SELECT
      sector_name        AS "sectorName",
      COUNT(*)           AS "count",
      SUM(total_cost)    AS "totalProjectCost"
    FROM ucl_agg
    WHERE sector_name IS NOT NULL
    GROUP BY sector_name
    ORDER BY "totalProjectCost" DESC
  `;

  const sectorRows = await db.sequelize.query(query, {
    type: db.Sequelize.QueryTypes.SELECT,
  });

  const allSectors = await db.sectors.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });
  const sectorIdByName = allSectors.reduce((acc, s) => {
    acc[s.name.toUpperCase().trim()] = s.Id;
    return acc;
  }, {});

  const totalProjectCostAll = sectorRows.reduce(
    (sum, row) => sum + (parseFloat(row.totalProjectCost) || 0),
    0
  );

  return sectorRows.map((row) => {
      const count = parseInt(row.count, 10) || 0;
      const totalProjectCost = parseFloat(row.totalProjectCost) || 0;
      const nameKey = (row.sectorName || "").toUpperCase().trim();
      const sectorId = sectorIdByName[nameKey]
        || (nameKey === "ANIMAL HUSBANDRY" ? sectorIdByName["ANIMAL HUSBANDARY"] : null)
        || null;
      const percentage =
        totalProjects > 0
          ? Math.round((count / totalProjects) * 10000) / 100
          : 0;
      const costPercentage =
        totalProjectCostAll > 0
          ? Math.round((totalProjectCost / totalProjectCostAll) * 10000) / 100
          : 0;
      return {
        sectorId: sectorId || null,
        name: row.sectorName,
        count,
        percentage,
        totalProjectCost,
        costPercentage,
      };
    });
};

const getSectorDistributionOrm = async () => {
  const totalProjects = await db.projects.count({
    where: { refStatusId: 1, isDeleted: 0 }
  });

  const projects = await db.projects.findAll({
    attributes: [
      "Id",
      [db.Sequelize.col("financialDetails.totalProjectCost"), "totalProjectCost"],
      [db.Sequelize.col("sector.name"), "sectorName"],
      [db.Sequelize.col("sector.Id"), "sectorId"]
    ],
    include: [
      {
        model: db.projectFinancialDetails,
        as: "financialDetails",
        attributes: [],
        required: false
      },
      {
        model: db.sectors,
        as: "sector",
        attributes: [],
        required: false
      }
    ],
    where: {
      refStatusId: 1,
      isDeleted: 0
    },
    raw: true
  });

  const allSectors = await db.sectors.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });
  const sectorIdByName = allSectors.reduce((acc, s) => {
    acc[s.name.toUpperCase().trim()] = s.Id;
    return acc;
  }, {});

  const sectorMap = new Map();
  for (const p of projects) {
    const rawKey = (p.sectorName || "").toUpperCase().trim();
    if (!rawKey) continue;

    let sectorId = p.sectorId || null;
    let sectorName = p.sectorName;

    if (sectorIdByName[rawKey]) {
      sectorId = sectorIdByName[rawKey];
    } else if (rawKey === "ANIMAL HUSBANDRY") {
      sectorId = sectorIdByName["ANIMAL HUSBANDARY"];
    }

    if (sectorId) {
      const found = allSectors.find(s => s.Id === sectorId);
      if (found) {
        sectorName = found.name;
      }
    }

    if (!sectorMap.has(sectorName)) {
      sectorMap.set(sectorName, {
        sectorId,
        sectorName,
        count: 0,
        totalProjectCost: 0
      });
    }

    const acc = sectorMap.get(sectorName);
    acc.count += 1;
    acc.totalProjectCost += parseFloat(p.totalProjectCost || 0);
  }

  const sectorRows = Array.from(sectorMap.values());
  const totalProjectCostAll = sectorRows.reduce(
    (sum, row) => sum + row.totalProjectCost,
    0
  );

  const mapped = sectorRows.map((row) => {
    const percentage =
      totalProjects > 0
        ? Math.round((row.count / totalProjects) * 10000) / 100
        : 0;
    const costPercentage =
      totalProjectCostAll > 0
        ? Math.round((row.totalProjectCost / totalProjectCostAll) * 10000) / 100
        : 0;
    return {
      sectorId: row.sectorId,
      name: row.sectorName,
      count: row.count,
      percentage,
      totalProjectCost: row.totalProjectCost,
      costPercentage,
    };
  });

  mapped.sort((a, b) => b.totalProjectCost - a.totalProjectCost);
  return mapped;
};

async function main() {
  console.log("Fetching raw...");
  const raw = await getSectorDistributionRaw();
  console.log("Fetching ORM...");
  const orm = await getSectorDistributionOrm();

  console.log("Raw count:", raw.length, "ORM count:", orm.length);
  console.log("Raw first 3:", raw.slice(0, 3));
  console.log("ORM first 3:", orm.slice(0, 3));

  process.exit(0);
}

main().catch(console.error);
