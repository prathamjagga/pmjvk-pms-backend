const db = require('../models');

// Reconstruct legacy functions from cf52f6a
const buildLegacyRawFilters = async (filters = {}) => {
  const { stateId, districtId, year, yearUpTo, yearFrom } = filters;
  const whereConditions = ["ucl.ref_status_id = 1", "ucl.is_deleted = 0"];
  const replacements = {};

  if (stateId) {
    const s = await db.states.findByPk(stateId);
    if (s) {
      whereConditions.push("ucl.state_code = :stateCode");
      replacements.stateCode = s.stateCode.trim();
    } else {
      whereConditions.push("FALSE");
    }
  }

  if (districtId) {
    const d = await db.districts.findByPk(districtId);
    if (d) {
      whereConditions.push("ucl.disct_code = :districtCode");
      replacements.districtCode = d.distCode;
    } else {
      whereConditions.push("FALSE");
    }
  }

  if (year && year !== "All") {
    const fy = await db.financialYears.findOne({
      where: {
        [db.Sequelize.Op.or]: [
          { startYear: parseInt(year, 10) || 0 },
          { value: year }
        ]
      }
    });
    if (fy) {
      whereConditions.push("ucl.year_approval = :yearValue");
      replacements.yearValue = fy.value;
    } else {
      whereConditions.push("ucl.year_approval = :yearValue");
      replacements.yearValue = year;
    }
  } else {
    if (yearUpTo) whereConditions.push(`ucl.year_approval <= '${yearUpTo}'`);
    if (yearFrom) whereConditions.push(`ucl.year_approval >= '${yearFrom}'`);
  }

  return { whereConditions, replacements };
};

const getLegacyStatusCondition = (status) => {
  if (!status || status === "All") return "";
  if (status === "Completed") return "";
  if (status === "WIP") {
    return " AND project_physical_status = 'Not Complete' AND work_in_progress_units > 0 ";
  }
  if (status === "Not Started") {
    return " AND project_physical_status = 'Not Complete' AND units_completed = 0 AND work_in_progress_units = 0 AND units_not_started > 0 ";
  }
  if (status === "TBD") {
    return " AND project_physical_status = 'Not Complete' AND units_completed = 0 AND work_in_progress_units = 0 AND units_to_be_dropped_active > 0 ";
  }
  if (status === "Overdue") {
    return " AND FALSE ";
  }
  return "";
};

const buildLegacyCteSql = (whereClause) => {
  return `
    WITH 
    ucl_agg AS (
      SELECT
        ucl.id AS legacy_id,
        ucl.project_id,
        ucl.disct_code,
        MIN(ucl.block_town_name) AS block_name,
        MIN(ucl.year_approval) AS year_approval,
        MIN(so.sector_name) AS sector_name,
        MIN(ucl.state_name) AS state_name,
        MIN(ucl.district_name) AS disc_name,
        MIN(ucl.msdp_items_name) AS project_type,
        MIN(ucl.ec_number) AS ec_number,
        MIN(ucl.sharing_ratio) AS sharing_ratio,
        MIN(ppt.name) AS pq_project_type,
        MAX(ucl.type) AS ucl_type,
        SUM(ucl.units_number) AS number_of_units,
        SUM(ucl.total_cost) AS total_cost,
        SUM(ucl.central_share) AS central_share,
        SUM(ucl.state_share) AS state_share,
        ucl.ec_meeting_first_date AS ec_meeting_date,
        ucl.as_date AS as_date,
        MIN(p."stateId") AS state_id,
        MIN(p."districtId") AS district_id,
        MIN(fy."startYear") as approval_fy_start_year
      FROM pmjvk_uc_legacy ucl
      LEFT JOIN sectors_old so ON so.id = ucl.msdp_sector_id
      LEFT JOIN projects p ON p."legacyId" = ucl.id
      LEFT JOIN "pqProjectTypes" ppt ON ppt."Id" = p."pqProjectTypeId"
      LEFT JOIN "financialYears" fy on fy."Id" = p."yearApproval"
      ${whereClause}
      GROUP BY ucl.id, ucl.project_id, ucl.disct_code, ucl.ec_meeting_first_date, ucl.as_date
    ),
    cert_agg AS (
      SELECT
        leg.id AS legacy_id,
        SUM(COALESCE(cert.total_uc_received,0)) AS total_uc_received,
        SUM(COALESCE(cert.total_uc_received_state,0)) AS total_uc_received_state,
        SUM(COALESCE(cert.total_expenditure,0)) AS total_central_expenditure
      FROM msdp_uc_certificate cert
      INNER JOIN pmjvk_uc_legacy leg ON leg.id = cert.pmjvk_uc_legacy_id
      WHERE cert.is_deleted = 0
        AND leg.ref_status_id = 1
        AND leg.is_deleted = 0
      GROUP BY leg.id
    ),
    pud_agg AS (
      SELECT
        leg.project_id,
        leg.disct_code,
        COUNT(*) AS total_nigrani_units,
        SUM(CASE WHEN (COALESCE(pud."noOfUnitsCompleted",0)) > 0 THEN 1 ELSE 0 END) AS completed_nigrani_units,
        SUM(CASE WHEN COALESCE(pud."noOfUnitsWorkInProgress",0) > 0 THEN 1 ELSE 0 END) AS wip_nigrani_units,
        SUM(CASE WHEN COALESCE(pud."noOfUnitsNotStarted",0) > 0 THEN 1 ELSE 0 END) AS not_started_nigrani_units,
        MAX(pud."titleOrProjectName") AS project_name,
        MAX(pud.organization) AS pud_organization,
        COALESCE(SUM(pud."noOfUnitsCompleted"),0)
          + COALESCE(SUM(pud."noOfUnitsCompletedNotFunctional"),0)
          + COALESCE(SUM(pud."noOfUnitsFunctional"),0) AS units_completed,
        SUM(pud."noOfUnitsWorkInProgress") AS work_in_progress_units,
        SUM(pud."noOfUnitsTobedropped") AS units_to_be_dropped,
        SUM(pud."centralRel1" + pud."centralRel2" + pud."centralRel3") AS total_central_release,
        SUM(pud."stateRel1" + pud."stateRel2" + pud."stateRel3") AS total_state_release,
        SUM(pud."noOfUnitsNotStarted") AS units_not_started,
        SUM(pud."droppedUnit") AS unit_dropped,
        SUM(CASE WHEN (pud."lat" is not null and pud."lng" is not null) THEN 1 ELSE 0 END) AS geotagged,
        SUM(CASE WHEN (pud."lat" is null or pud."lng" is null) THEN 1 ELSE 0 END) AS non_geotagged,
        SUM(CASE WHEN r."name" = 'Field Officer' THEN 1 ELSE 0 END) as field_officer_assigned,
        MIN(leg.total_cost) AS total_cost,          
        MIN(leg.central_share) AS central_share,   
        MIN(leg.state_share) AS state_share
      FROM "projectUnitDetails" pud
      INNER JOIN pmjvk_uc_legacy leg ON leg.id = pud."pmjvkUcLegacyId"
      LEFT JOIN "userProjects" up on up."projectId" = pud."Id"
      LEFT JOIN "users" u on u."Id" = up."userId"
      LEFT JOIN "roles" r on r."Id" = u."roleId"
      WHERE COALESCE(pud."isDeleted", 0) = 0
        AND leg.ref_status_id = 1
        AND leg.is_deleted = 0
        AND coalesce(pud."droppedUnit", 0) = 0
      GROUP BY leg.project_id, leg.disct_code
    ),
    final AS (
      SELECT
        ua.legacy_id,
        ua.project_id,
        ua.state_id,
        ua.district_id,
        CASE
          WHEN ua.ucl_type = 'central' THEN pa.pud_organization
          ELSE ua.state_name
        END AS state_name,
        ua.disc_name,
        ua.block_name,
        ua.ec_number,
        ua.sharing_ratio,
        ua.year_approval,
        ua.ec_meeting_date,
        ua.as_date,
        pa.project_name,
        ua.sector_name,
        ua.pq_project_type,
        ua.project_type,
        ua.approval_fy_start_year,
        COALESCE(pa.total_cost, 0) AS total_cost,
        COALESCE(pa.central_share, 0) AS central_share,
        COALESCE(pa.state_share, 0) AS state_share,
        COALESCE(pa.completed_nigrani_units, 0) AS completed_nigrani_units,
        COALESCE(pa.wip_nigrani_units, 0) AS wip_nigrani_units,
        COALESCE(pa.not_started_nigrani_units, 0) AS not_started_nigrani_units,
        COALESCE(pa.total_nigrani_units, 0) AS total_nigrani_units,
        COALESCE(pa.total_central_release, 0) AS total_central_release,
        COALESCE(pa.total_state_release, 0) AS total_state_release,
        ua.number_of_units,
        COALESCE(pa.units_completed, 0) AS units_completed,
        COALESCE(pa.unit_dropped, 0) AS unit_dropped,
        COALESCE(pa.work_in_progress_units, 0) AS work_in_progress_units,
        COALESCE(pa.units_to_be_dropped, 0) AS units_to_be_dropped,
        COALESCE(pa.units_not_started, 0) AS units_not_started,
        COALESCE(pa.geotagged, 0) AS geotagged,
        COALESCE(pa.non_geotagged, 0) AS non_geotagged,
        COALESCE(pa.field_officer_assigned, 0) AS field_officer_assigned,
        COALESCE(ca.total_uc_received,0) AS total_uc_received,
        COALESCE(ca.total_uc_received_state,0) AS total_uc_received_state,
        COALESCE(ca.total_central_expenditure,0) AS total_central_expenditure,
        0 AS total_uc_submitted,
        CASE
          WHEN ua.number_of_units = COALESCE(pa.units_completed,0) + COALESCE(pa.unit_dropped,0)
          THEN 'Complete'
          ELSE 'Not Complete'
        END AS project_physical_status
      FROM ucl_agg ua
      LEFT JOIN pud_agg pa ON ua.project_id = pa.project_id AND ua.disct_code = pa.disct_code
      LEFT JOIN cert_agg ca ON ua.legacy_id = ca.legacy_id
    )
  `;
};

const getLegacyCteSqlAndReplacements = async (filters = {}) => {
  const { whereConditions, replacements } = await buildLegacyRawFilters(filters);
  const whereClause = whereConditions.length > 0 ? ` WHERE ${whereConditions.join(" AND ")} ` : "";
  const statusFilterSql = getLegacyStatusCondition(filters.status);

  let stateNameFilterSql = "";
  if (filters.stateId) {
    const s = await db.states.findByPk(filters.stateId);
    if (s) {
      replacements.filterStateId = s.Id;
      
      const stateNames = [s.name.toLowerCase().trim()];
      if (s.Id === '8079f6757d8c447') { // Andaman old
        stateNames.push("andaman & nicobar");
        stateNames.push("andaman and nicobar");
      } else if (s.Id === '5eeded98f366485') { // Andaman new
        stateNames.push("andaman and nicobar islands");
        stateNames.push("andaman & nicobar islands");
      } else if (s.Id === '1151d62640264d7') { // Tamilnadu old
        stateNames.push("tamilnadu");
        stateNames.push("tamil nadu");
      } else if (s.Id === '6e1368129c0f401') { // Tamil Nadu new
        stateNames.push("tamil nadu");
        stateNames.push("tamilnadu");
      } else if (s.Id === 'ede86b64dafc40a') { // J&K old
        stateNames.push("jammu & kashmir");
      } else if (s.Id === 'e8ad12c8a0044df') { // J&K new
        stateNames.push("jammu and kashmir");
      } else if (s.Id === '5871cfd38d464a6') { // UP
        stateNames.push("uttar pradesh");
        stateNames.push("uttarp.");
      }

      replacements.filterStateNames = stateNames;
      stateNameFilterSql = ` AND (state_name IS NULL OR LOWER(state_name) IN (:filterStateNames)) `;
    }
  }

  const cte = buildLegacyCteSql(whereClause);
  return { cte, replacements, statusFilterSql, stateNameFilterSql };
};

const runLegacyQuery = async (query, replacements) => {
  const rows = await db.sequelize.query(query, {
    replacements,
    type: db.Sequelize.QueryTypes.SELECT,
  });
  return rows;
};

const getPmjvkLegacyStatewiseStatusCounts = async (filters = {}) => {
  const { cte, replacements, statusFilterSql, stateNameFilterSql } = await getLegacyCteSqlAndReplacements(filters);
  const query = `
    ${cte}
    SELECT
      state_name AS "stateName",
      SUM(number_of_units) AS "totalProjects",
      SUM(units_completed) AS "completedProjects",
      SUM(work_in_progress_units) AS "wipProjects",
      SUM(units_not_started) AS "notStartedProjects",
      SUM(unit_dropped) AS "totalDroppedUnits",
      SUM(total_central_release) AS "totalCentralRelease",
      SUM(total_cost) AS "totalProjectCost",
      SUM(central_share) AS "totalCentralSupport",
      SUM(state_share) AS "totalStateSupport",
      SUM(total_uc_received) AS "totalCentralUcReceived",
      SUM(total_uc_received_state) AS "totalStateUcReceived"
    FROM final
    WHERE TRUE ${statusFilterSql} ${stateNameFilterSql}
    GROUP BY state_name
    ORDER BY state_name ASC
  `;

  const rows = await runLegacyQuery(query, replacements);
  
  const allStates = await db.states.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });

  const stateMap = new Map();
  for (const row of rows) {
    const totalProjects = Number(row.totalProjects || 0);
    const completedProjects = Number(row.completedProjects || 0);
    const wipProjects = Number(row.wipProjects || 0);
    const notStartedProjects = Number(row.notStartedProjects || 0);
    const totalDroppedUnits = Number(row.totalDroppedUnits || 0);
    const totalCentralRelease = Number(row.totalCentralRelease || 0) / 10000000.0;
    const totalProjectCost = Number(row.totalProjectCost || 0) / 10000000.0;
    const totalCentralSupport = Number(row.totalCentralSupport || 0) / 10000000.0;
    const totalStateSupport = Number(row.totalStateSupport || 0) / 10000000.0;
    const totalCentralUcReceived = Number(row.totalCentralUcReceived || 0) / 10000000.0;
    const totalStateUcReceived = Number(row.totalStateUcReceived || 0) / 10000000.0;

    let resolvedStateId = null;
    let resolvedStateName = row.stateName || "Unknown";

    if (row.stateName) {
      const cleanName = row.stateName.toUpperCase().trim();
      if (cleanName === "TAMILNADU") {
        resolvedStateId = '1151d62640264d7';
        resolvedStateName = 'Tamilnadu';
      } else if (cleanName === "TAMIL NADU" || cleanName === "TAMIL NADU ") {
        resolvedStateId = '6e1368129c0f401';
        resolvedStateName = 'TAMIL NADU';
      } else if (cleanName === "ANDAMAN & NICOBAR" || cleanName === "ANDAMAN AND NICOBAR") {
        resolvedStateId = '8079f6757d8c447';
        resolvedStateName = 'Andaman & Nicobar';
      } else if (cleanName === "ANDAMAN AND NICOBAR ISLANDS" || cleanName === "ANDAMAN & NICOBAR ISLANDS") {
        resolvedStateId = '5eeded98f366485';
        resolvedStateName = 'ANDAMAN AND NICOBAR ISLANDS';
      } else if (cleanName === "PONDICHERRY") {
        resolvedStateId = 'a95b9ce48e46472';
        resolvedStateName = 'PONDICHERRY';
      } else if (cleanName === "PUDUCHERRY") {
        resolvedStateId = '5f930ca62e42460';
        resolvedStateName = 'PUDUCHERRY';
      } else if (cleanName === "JAMMU & KASHMIR" || row.stateName.trim() === "Jammu & Kashmir") {
        resolvedStateId = 'ede86b64dafc40a';
        resolvedStateName = 'Jammu & Kashmir';
      } else if (cleanName === "JAMMU AND KASHMIR") {
        resolvedStateId = 'e8ad12c8a0044df';
        resolvedStateName = 'JAMMU AND KASHMIR';
      } else if (cleanName === "THE DADRA AND NAGAR HAVELI") {
        resolvedStateId = '19903f086739496';
        resolvedStateName = 'THE DADRA AND NAGAR HAVELI';
      } else if (cleanName === "THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU") {
        resolvedStateId = '79cfe039e8bb4a0';
        resolvedStateName = 'THE DADRA AND NAGAR HAVELI AND DAMAN AND DIU';
      } else if (cleanName === "WEST BENGAL") {
        resolvedStateId = '8f7dfb22a259400';
        resolvedStateName = 'WEST BENGAL';
      } else if (cleanName === "UTTAR PRADESH" || cleanName === "UTTARP.") {
        resolvedStateId = '5871cfd38d464a6';
        resolvedStateName = 'UTTAR PRADESH';
      } else {
        const found = allStates.find(s => s.name.toUpperCase().trim() === cleanName);
        if (found) {
          resolvedStateId = found.Id;
          resolvedStateName = found.name;
        }
      }
    }

    const key = resolvedStateId || ('UNKNOWN_' + resolvedStateName.toUpperCase().trim());
    if (!stateMap.has(key)) {
      stateMap.set(key, {
        stateName: resolvedStateName,
        stateId: resolvedStateId,
        totalProjects: 0,
        completedProjects: 0,
        wipProjects: 0,
        notStartedProjects: 0,
        overdueProjects: 0,
        totalGeoTaggedUnits: 0,
        totalNonGeoTaggedUnits: 0,
        totalDroppedUnits: 0,
        totalCentralRelease: 0,
        totalProjectCost: 0,
        totalCentralSupport: 0,
        totalStateSupport: 0,
        totalCentralUcReceived: 0,
        totalStateUcReceived: 0,
      });
    }

    const acc = stateMap.get(key);
    acc.totalProjects += totalProjects;
    acc.completedProjects += completedProjects;
    acc.wipProjects += wipProjects;
    acc.notStartedProjects += notStartedProjects;
    acc.totalDroppedUnits += totalDroppedUnits;
    acc.totalCentralRelease += totalCentralRelease;
    acc.totalProjectCost += totalProjectCost;
    acc.totalCentralSupport += totalCentralSupport;
    acc.totalStateSupport += totalStateSupport;
    acc.totalCentralUcReceived += totalCentralUcReceived;
    acc.totalStateUcReceived += totalStateUcReceived;
  }

  const stateWise = Array.from(stateMap.values()).map((acc) => {
    return {
      stateName: acc.stateName,
      stateId: acc.stateId,
      totalProjects: acc.totalProjects,
      completedProjects: acc.completedProjects,
      wipProjects: acc.wipProjects,
      notStartedProjects: acc.notStartedProjects,
    };
  });

  const overall = stateWise.reduce((acc, s) => {
    acc.totalProjects += s.totalProjects;
    acc.completedProjects += s.completedProjects;
    acc.wipProjects += s.wipProjects;
    acc.notStartedProjects += s.notStartedProjects;
    return acc;
  }, { totalProjects: 0, completedProjects: 0, wipProjects: 0, notStartedProjects: 0 });

  return { overall, stateWise };
};

async function main() {
  console.log('--- Running legacy query for stateId = 1151d62640264d7 ---');
  const res = await getPmjvkLegacyStatewiseStatusCounts({ stateId: '1151d62640264d7' });
  console.log('Legacy result:');
  console.log(JSON.stringify(res, null, 2));
  process.exit(0);
}
main().catch(console.error);
