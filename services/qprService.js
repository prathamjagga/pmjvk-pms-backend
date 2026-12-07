"use strict";

const { Op } = require("sequelize");
const db = require("../models");
const {
  QPR_PHYSICAL_STATUSES,
  getStatusTransitionError,
  isQprUnitUpdatable,
  getLegacyQprPhysicalStatus,
} = require("../utils/qprPhysicalStatus");
const {
  getCumulativeProgress,
  getProgressUpdateError,
} = require("../utils/qprNonInfraProgress");

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const escapeLike = (value) => String(value).replace(/([\\%_])/g, "\\$1");

const parsePositiveInteger = (
  value,
  fallback,
  field,
  max = Number.MAX_SAFE_INTEGER
) => {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) {
    throw createError(`${field} must be a positive integer no greater than ${max}`, 400);
  }
  return parsed;
};

const isNotDeleted = {
  [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }],
};

const PROJECT_STATUS_COLUMNS = new Map([
  ["Not Started", "not_started_units"],
  ["WIP", "wip_units"],
  ["Completed", "completed_units"],
  ["Functional", "functional_units"],
]);

const mapLatestStatusByUnit = (historyRows) => {
  const latestByUnit = new Map();
  for (const row of historyRows) {
    if (!latestByUnit.has(row.unitId)) latestByUnit.set(row.unitId, row);
  }
  return latestByUnit;
};

const getLatestHistoryForUnits = async (unitIds) => {
  if (!unitIds.length) return new Map();

  const rows = await db.qprPhysicalStatusHistory.findAll({
    where: { unitId: { [Op.in]: unitIds } },
    order: [["changedAt", "DESC"], ["Id", "DESC"]],
  });
  return mapLatestStatusByUnit(rows);
};

const mapUnit = (row, latestStatus) => {
  const unit = row.get({ plain: true });
  const statusEvent = latestStatus || null;
  const storedUnitCost =
    unit.unitCost == null || unit.unitCost === ""
      ? null
      : Number(unit.unitCost);
  const unitCost =
    storedUnitCost == null || !Number.isFinite(storedUnitCost)
      ? null
      : storedUnitCost < 10000
        ? storedUnitCost * 100000
        : storedUnitCost;
  const totalProjectCost = Number(
    unit.project?.financialDetails?.totalProjectCost || 0
  );
  const centralSupport = Number(
    unit.project?.financialDetails?.centralSupport || 0
  );
  const centralShareCost =
    unitCost != null && totalProjectCost > 0
      ? Number(
          (
            unitCost *
            (centralSupport / totalProjectCost)
          ).toFixed(2)
        )
      : null;

  return {
    Id: unit.Id,
    unitId: unit.unitId || null,
    unitCode: unit.unitCode || null,
    title: unit.titleOrProjectName || unit.project?.projectName || null,
    unitCost,
    centralShareCost,
    project: unit.project
      ? {
          Id: unit.project.Id,
          projectName: unit.project.projectName || null,
          projectUniqueId: unit.project.projectUniqueId || null,
          yearOfApproval:
            unit.project.approvalFinancialYear?.value || null,
          infrastructureType: unit.project.infrastructureType || null,
        }
      : null,
    state: unit.state || unit.project?.state
      ? {
          Id: (unit.state || unit.project.state).Id,
          name: (unit.state || unit.project.state).name,
        }
      : null,
    district: unit.district
      ? { Id: unit.district.Id, name: unit.district.name }
      : null,
    block: unit.block ? { Id: unit.block.Id, name: unit.block.name } : null,
    droppedUnit: Number(unit.droppedUnit || 0),
    noOfUnitsTobedropped: Number(unit.noOfUnitsTobedropped || 0),
    physicalStatus:
      statusEvent?.toStatus || getLegacyQprPhysicalStatus(unit),
    lastUpdatedAt: statusEvent?.changedAt || null,
    lastUpdatedBy: statusEvent
      ? {
          userId: statusEvent.changedBy,
          name: statusEvent.changedByName,
        }
      : null,
    isUpdatable: isQprUnitUpdatable(unit),
  };
};

const listQprUnits = async ({
  page = 1,
  limit = 20,
  search = "",
  projectId,
  stateId,
  districtId,
} = {}) => {
  const pageNum = parsePositiveInteger(page, 1, "page");
  const limitNum = parsePositiveInteger(limit, 20, "limit", 100);
  const where = {
    ...isNotDeleted,
    deletedAt: null,
  };

  if (projectId) where.projectId = String(projectId).trim();
  if (stateId) where.stateId = String(stateId).trim();
  if (districtId) where.districtId = String(districtId).trim();

  const term = String(search || "").trim();
  if (term) {
    const pattern = `%${escapeLike(term)}%`;
    where[Op.and] = [
      {
        [Op.or]: [
          { titleOrProjectName: { [Op.iLike]: pattern } },
          { Id: { [Op.iLike]: pattern } },
          { unitCode: { [Op.iLike]: pattern } },
          { unitId: { [Op.iLike]: pattern } },
          { "$project.projectName$": { [Op.iLike]: pattern } },
          { "$project.projectUniqueId$": { [Op.iLike]: pattern } },
        ],
      },
    ];
  }

  const { count, rows } = await db.projectUnitDetails.findAndCountAll({
    where,
    attributes: [
      "Id",
      "unitId",
      "unitCode",
      "titleOrProjectName",
      "unitCost",
      "projectId",
      "stateId",
      "districtId",
      "blockId",
      "droppedUnit",
      "noOfUnitsTobedropped",
      "noOfUnitsCompleted",
      "noOfUnitsCompletedNotFunctional",
      "noOfUnitsFunctional",
      "noOfUnitsWorkInProgress",
      "noOfUnitsNotStarted",
    ],
    include: [
      {
        model: db.projects,
        as: "project",
        attributes: [
          "Id",
          "projectName",
          "projectUniqueId",
          "infrastructureType",
        ],
        required: true,
        where: {
          isPmjvk: 0,
          deletedAt: null,
          ...isNotDeleted,
        },
        include: [
          {
            model: db.financialYears,
            as: "approvalFinancialYear",
            attributes: ["value"],
            required: false,
          },
          {
            model: db.states,
            as: "state",
            attributes: ["Id", "name"],
            required: false,
          },
          {
            model: db.projectFinancialDetails,
            as: "financialDetails",
            attributes: ["totalProjectCost", "centralSupport"],
            required: false,
          },
        ],
      },
      {
        model: db.states,
        as: "state",
        attributes: ["Id", "name"],
        required: false,
      },
      {
        model: db.districts,
        as: "district",
        attributes: ["Id", "name"],
        required: false,
      },
      {
        model: db.blocks,
        as: "block",
        attributes: ["Id", "name"],
        required: false,
      },
    ],
    order: [["titleOrProjectName", "ASC"], ["Id", "ASC"]],
    limit: limitNum,
    offset: (pageNum - 1) * limitNum,
    distinct: true,
  });

  const latestStatusByUnit = await getLatestHistoryForUnits(
    rows.map((row) => row.Id)
  );
  const data = rows.map((row) =>
    mapUnit(row, latestStatusByUnit.get(row.Id))
  );

  return {
    data,
    pagination: {
      total: count,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(count / limitNum),
    },
  };
};

const listQprProjects = async ({
  page = 1,
  limit = 20,
  pagination = true,
  search = "",
  projectId,
  stateId,
  districtId,
  physicalStatus,
  transaction,
} = {}) => {
  const pageNum = parsePositiveInteger(page, 1, "page");
  const limitNum = parsePositiveInteger(limit, 20, "limit", 100);
  const paginationDisabled = ["false", "0", "no"].includes(
    String(pagination).trim().toLowerCase()
  );
  const requestedStatus = String(physicalStatus || "").trim();

  if (
    requestedStatus &&
    !PROJECT_STATUS_COLUMNS.has(requestedStatus)
  ) {
    throw createError(
      `physicalStatus must be one of: ${QPR_PHYSICAL_STATUSES.join(", ")}`,
      400
    );
  }

  const filters = [
    'p."isPmjvk" = 0',
    'p."deletedAt" IS NULL',
    '(p."isDeleted" IS NULL OR p."isDeleted" = 0)',
  ];
  const replacements = paginationDisabled
    ? {}
    : { limit: limitNum, offset: (pageNum - 1) * limitNum };

  const resolvedProjectId = String(projectId || "").trim();
  const resolvedStateId = String(stateId || "").trim();
  const resolvedDistrictId = String(districtId || "").trim();
  const searchTerm = String(search || "").trim();

  if (resolvedProjectId) {
    filters.push('p."Id" = :projectId');
    replacements.projectId = resolvedProjectId;
  }
  if (resolvedStateId) {
    filters.push('COALESCE(p."stateId", d."stateId") = :stateId');
    replacements.stateId = resolvedStateId;
  }
  if (resolvedDistrictId) {
    filters.push('p."districtId" = :districtId');
    replacements.districtId = resolvedDistrictId;
  }
  if (searchTerm) {
    filters.push(`(
      POSITION(LOWER(:search) IN LOWER(COALESCE(p."projectName", ''))) > 0
      OR POSITION(LOWER(:search) IN LOWER(COALESCE(p."projectUniqueId", ''))) > 0
      OR POSITION(LOWER(:search) IN LOWER(COALESCE(p."blockTownName", ''))) > 0
      OR POSITION(LOWER(:search) IN LOWER(COALESCE(p."districtName", d."name", ''))) > 0
      OR POSITION(LOWER(:search) IN LOWER(COALESCE(p."stateName", s."name", ''))) > 0
      OR EXISTS (
        SELECT 1
        FROM "projectUnitDetails" search_unit
        WHERE search_unit."projectId" = p."Id"
          AND search_unit."deletedAt" IS NULL
          AND (search_unit."isDeleted" IS NULL OR search_unit."isDeleted" = 0)
          AND (
            POSITION(LOWER(:search) IN LOWER(COALESCE(search_unit."titleOrProjectName", ''))) > 0
            OR POSITION(LOWER(:search) IN LOWER(COALESCE(search_unit."unitCode", ''))) > 0
            OR POSITION(LOWER(:search) IN LOWER(COALESCE(search_unit."unitId", ''))) > 0
          )
      )
    )`);
    replacements.search = searchTerm;
  }

  const statusFilter = requestedStatus
    ? `${PROJECT_STATUS_COLUMNS.get(requestedStatus)} > 0`
    : "TRUE";
  const pageClause = paginationDisabled
    ? ""
    : "LIMIT :limit OFFSET :offset";

  const [result] = await db.sequelize.query(
    `
      WITH eligible_projects AS (
        SELECT
          p."Id" AS project_id,
          p."projectName" AS project_name,
          p."projectUniqueId" AS project_code,
          UPPER(COALESCE(p."infrastructureType", '')) AS infrastructure_type,
          COALESCE(p."nUnits", p."numberOfUnits", 0)::numeric AS sanctioned_units,
          COALESCE(financial."totalProjectCost", 0)::numeric * 100000 AS total_cost,
          COALESCE(financial."centralSupport", 0)::numeric * 100000 AS central_share,
          COALESCE(sector."name", project_type_sector."name") AS sector_name,
          COALESCE(project_type."name", p."msdpItemsName", p."projectTypeString") AS project_type,
          fy."value" AS year_of_approval,
          COALESCE(NULLIF(BTRIM(p."blockTownName"), ''), b."name") AS place_name,
          COALESCE(NULLIF(BTRIM(p."districtName"), ''), d."name") AS district_name,
          COALESCE(NULLIF(BTRIM(p."stateName"), ''), s."name") AS state_name
        FROM "projects" p
        LEFT JOIN "districts" d ON d."Id" = p."districtId"
        LEFT JOIN "states" s ON s."Id" = COALESCE(p."stateId", d."stateId")
        LEFT JOIN "blocks" b ON b."Id" = p."blockId"
        LEFT JOIN "financialYears" fy ON fy."Id" = p."yearApproval"
        LEFT JOIN "projectFinancialDetails" financial
          ON financial."projectId" = p."Id"
        LEFT JOIN "projectTypes" project_type
          ON project_type."Id" = p."projectTypeId"
        LEFT JOIN "sectors" sector
          ON sector."Id" = p."sectorId"
        LEFT JOIN "sectors" project_type_sector
          ON project_type_sector."Id" = project_type."sectorId"
        WHERE ${filters.join("\n          AND ")}
      ),
      latest_non_infra_progress AS (
        SELECT DISTINCT ON (progress."projectId")
          progress."projectId",
          progress."notStarted",
          progress."workStarted",
          progress."completed",
          progress."functional",
          progress."updatedBy",
          progress."updatedByName",
          progress."updatedAt"
        FROM "qprNonInfraProgressHistory" progress
        ORDER BY progress."projectId", progress."updatedAt" DESC, progress."Id" DESC
      ),
      unit_status_changes AS (
        SELECT
          history."unitId",
          (ARRAY_AGG(history."fromStatus" ORDER BY history."changedAt", history."Id"))[1] AS initial_status,
          (ARRAY_AGG(history."toStatus" ORDER BY history."changedAt" DESC, history."Id" DESC))[1] AS current_status
        FROM "qprPhysicalStatusHistory" history
        GROUP BY history."unitId"
      ),
      project_unit_rows AS (
        SELECT
          unit."projectId" AS project_id,
          project.infrastructure_type,
          project.sanctioned_units,
          GREATEST(COALESCE(unit."droppedUnit", 0), 0)::numeric AS dropped_units,
          GREATEST(COALESCE(unit."noOfUnitsTobedropped", 0), 0)::numeric AS to_be_dropped_units,
          CASE
            WHEN project.infrastructure_type = 'INFRA'
              AND status_change.current_status IS NOT NULL
              THEN CASE WHEN status_change.current_status = 'Completed' THEN 1 ELSE 0 END
            ELSE COALESCE(unit."noOfUnitsCompleted", 0)
              + COALESCE(unit."noOfUnitsCompletedNotFunctional", 0)
          END::numeric AS completed_units,
          CASE
            WHEN project.infrastructure_type = 'INFRA'
              AND status_change.current_status IS NOT NULL
              THEN CASE WHEN status_change.current_status = 'Functional' THEN 1 ELSE 0 END
            ELSE COALESCE(unit."noOfUnitsFunctional", 0)
          END::numeric AS functional_units,
          CASE
            WHEN project.infrastructure_type = 'INFRA'
              AND status_change.current_status IS NOT NULL
              THEN CASE WHEN status_change.current_status = 'WIP' THEN 1 ELSE 0 END
            ELSE COALESCE(unit."noOfUnitsWorkInProgress", 0)
          END::numeric AS wip_units,
          CASE
            WHEN project.infrastructure_type = 'INFRA'
              AND status_change.current_status IS NOT NULL
              THEN CASE WHEN status_change.current_status = 'Not Started' THEN 1 ELSE 0 END
            WHEN COALESCE(unit."noOfUnitsNotStarted", 0) > 0
              THEN unit."noOfUnitsNotStarted"
            WHEN project.infrastructure_type = 'INFRA'
              AND status_change.current_status IS NULL
              AND COALESCE(unit."droppedUnit", 0) <= 0
              AND COALESCE(unit."noOfUnitsTobedropped", 0) <= 0
              AND COALESCE(unit."noOfUnitsCompleted", 0) = 0
              AND COALESCE(unit."noOfUnitsCompletedNotFunctional", 0) = 0
              AND COALESCE(unit."noOfUnitsFunctional", 0) = 0
              AND COALESCE(unit."noOfUnitsWorkInProgress", 0) = 0
              THEN 1
            ELSE 0
          END::numeric AS not_started_units,
          CASE
            WHEN project.infrastructure_type <> 'INFRA'
              AND status_change.initial_status IS NOT NULL
              THEN CASE WHEN status_change.initial_status = 'Completed' THEN -1 ELSE 0 END
                + CASE WHEN status_change.current_status = 'Completed' THEN 1 ELSE 0 END
            ELSE 0
          END::numeric AS completed_delta,
          CASE
            WHEN project.infrastructure_type <> 'INFRA'
              AND status_change.initial_status IS NOT NULL
              THEN CASE WHEN status_change.initial_status = 'Functional' THEN -1 ELSE 0 END
                + CASE WHEN status_change.current_status = 'Functional' THEN 1 ELSE 0 END
            ELSE 0
          END::numeric AS functional_delta,
          CASE
            WHEN project.infrastructure_type <> 'INFRA'
              AND status_change.initial_status IS NOT NULL
              THEN CASE WHEN status_change.initial_status = 'WIP' THEN -1 ELSE 0 END
                + CASE WHEN status_change.current_status = 'WIP' THEN 1 ELSE 0 END
            ELSE 0
          END::numeric AS wip_delta,
          CASE
            WHEN project.infrastructure_type <> 'INFRA'
              AND status_change.initial_status IS NOT NULL
              THEN CASE WHEN status_change.initial_status = 'Not Started' THEN -1 ELSE 0 END
                + CASE WHEN status_change.current_status = 'Not Started' THEN 1 ELSE 0 END
            ELSE 0
          END::numeric AS not_started_delta
        FROM "projectUnitDetails" unit
        INNER JOIN eligible_projects project
          ON project.project_id = unit."projectId"
        LEFT JOIN unit_status_changes status_change
          ON status_change."unitId" = unit."Id"
        WHERE unit."deletedAt" IS NULL
          AND (unit."isDeleted" IS NULL OR unit."isDeleted" = 0)
      ),
      project_status_counts AS (
        SELECT
          unit_rows.project_id,
          COALESCE(SUM(unit_rows.dropped_units), 0)::int AS dropped_units,
          COALESCE(SUM(unit_rows.to_be_dropped_units), 0)::int AS to_be_dropped_units,
          GREATEST(COALESCE(SUM(unit_rows.completed_units + unit_rows.completed_delta), 0), 0)::int AS completed_units,
          GREATEST(COALESCE(SUM(unit_rows.functional_units + unit_rows.functional_delta), 0), 0)::int AS functional_units,
          GREATEST(COALESCE(SUM(unit_rows.wip_units + unit_rows.wip_delta), 0), 0)::int AS wip_units,
          GREATEST(
            CASE
              WHEN MAX(unit_rows.infrastructure_type) = 'INFRA'
                THEN COALESCE(SUM(unit_rows.not_started_units), 0)
              ELSE GREATEST(
                MAX(unit_rows.sanctioned_units)
                  - COALESCE(SUM(
                    unit_rows.completed_units
                    + unit_rows.functional_units
                    + unit_rows.wip_units
                    + unit_rows.not_started_units
                    + unit_rows.dropped_units
                    + unit_rows.to_be_dropped_units
                  ), 0),
                0
              ) + COALESCE(SUM(unit_rows.not_started_units), 0)
            END + COALESCE(SUM(unit_rows.not_started_delta), 0),
            0
          )::int AS not_started_units
        FROM project_unit_rows unit_rows
        GROUP BY unit_rows.project_id
      ),
      project_status_totals AS (
        SELECT
          counts.*,
          CASE
            WHEN project.infrastructure_type = 'NON-INFRA'
              AND project.sanctioned_units > 0
              THEN GREATEST(
                project.sanctioned_units
                  - counts.dropped_units
                  - counts.to_be_dropped_units,
                0
              )::int
            ELSE counts.not_started_units
              + counts.wip_units
              + counts.completed_units
              + counts.functional_units
          END AS updateable_units
        FROM project_status_counts counts
        INNER JOIN eligible_projects project
          ON project.project_id = counts.project_id
      ),
      project_progress_counts AS (
        SELECT
          project.*,
          counts.dropped_units,
          counts.to_be_dropped_units,
          counts.updateable_units,
          CASE
            WHEN project.infrastructure_type = 'NON-INFRA' AND progress."projectId" IS NOT NULL
              THEN progress."notStarted"
            WHEN project.infrastructure_type = 'NON-INFRA'
              AND project.sanctioned_units > 0
              THEN GREATEST(
                counts.updateable_units
                  - LEAST(counts.functional_units, counts.updateable_units)
                  - LEAST(
                    counts.completed_units,
                    GREATEST(
                      counts.updateable_units
                        - LEAST(counts.functional_units, counts.updateable_units),
                      0
                    )
                  )
                  - LEAST(
                    counts.wip_units,
                    GREATEST(
                      counts.updateable_units
                        - LEAST(counts.functional_units, counts.updateable_units)
                        - LEAST(
                          counts.completed_units,
                          GREATEST(
                            counts.updateable_units
                              - LEAST(counts.functional_units, counts.updateable_units),
                            0
                          )
                        ),
                      0
                    )
                  ),
                0
              )
            ELSE counts.not_started_units
          END AS not_started_units,
          CASE
            WHEN project.infrastructure_type = 'NON-INFRA' AND progress."projectId" IS NOT NULL
              THEN progress."workStarted" - progress."completed"
            WHEN project.infrastructure_type = 'NON-INFRA'
              AND project.sanctioned_units > 0
              THEN LEAST(
                counts.wip_units,
                GREATEST(
                  counts.updateable_units
                    - LEAST(counts.functional_units, counts.updateable_units)
                    - LEAST(
                      counts.completed_units,
                      GREATEST(
                        counts.updateable_units
                          - LEAST(counts.functional_units, counts.updateable_units),
                        0
                      )
                    ),
                  0
                )
              )
            ELSE counts.wip_units
          END AS wip_units,
          CASE
            WHEN project.infrastructure_type = 'NON-INFRA' AND progress."projectId" IS NOT NULL
              THEN progress."completed" - progress."functional"
            WHEN project.infrastructure_type = 'NON-INFRA'
              AND project.sanctioned_units > 0
              THEN LEAST(
                counts.completed_units,
                GREATEST(
                  counts.updateable_units
                    - LEAST(counts.functional_units, counts.updateable_units),
                  0
                )
              )
            ELSE counts.completed_units
          END AS completed_units,
          CASE
            WHEN project.infrastructure_type = 'NON-INFRA' AND progress."projectId" IS NOT NULL
              THEN progress."functional"
            WHEN project.infrastructure_type = 'NON-INFRA'
              AND project.sanctioned_units > 0
              THEN LEAST(counts.functional_units, counts.updateable_units)
            ELSE counts.functional_units
          END AS functional_units,
          progress."notStarted" AS saved_not_started,
          progress."workStarted" AS saved_work_started,
          progress."completed" AS saved_completed,
          progress."functional" AS saved_functional,
          progress."updatedByName" AS progress_updated_by,
          progress."updatedBy" AS progress_updated_by_id,
          progress."updatedAt" AS progress_updated_at
        FROM eligible_projects project
        INNER JOIN project_status_totals counts
          ON counts.project_id = project.project_id
        LEFT JOIN latest_non_infra_progress progress
          ON progress."projectId" = project.project_id
      ),
      project_data AS (
        SELECT
          progress_counts.*,
          (
            progress_counts.not_started_units
            + progress_counts.wip_units
            + progress_counts.completed_units
            + progress_counts.functional_units
          )::int AS units,
          CASE
            WHEN progress_counts.not_started_units
              + progress_counts.wip_units
              + progress_counts.completed_units
              + progress_counts.functional_units = 0
              THEN 'Dropped / To Be Dropped'
            WHEN progress_counts.not_started_units = (
              progress_counts.not_started_units
              + progress_counts.wip_units
              + progress_counts.completed_units
              + progress_counts.functional_units
            ) THEN 'Not Started'
            WHEN progress_counts.wip_units = (
              progress_counts.not_started_units
              + progress_counts.wip_units
              + progress_counts.completed_units
              + progress_counts.functional_units
            ) THEN 'WIP'
            WHEN progress_counts.completed_units = (
              progress_counts.not_started_units
              + progress_counts.wip_units
              + progress_counts.completed_units
              + progress_counts.functional_units
            ) THEN 'Completed'
            WHEN progress_counts.functional_units = (
              progress_counts.not_started_units
              + progress_counts.wip_units
              + progress_counts.completed_units
              + progress_counts.functional_units
            ) THEN 'Functional'
            ELSE 'Mixed'
          END AS stage
        FROM project_progress_counts progress_counts
      ),
      visible_projects AS (
        SELECT * FROM project_data
        WHERE NOT (
          units = 0
          AND dropped_units > 0
          AND to_be_dropped_units = 0
        )
      ),
      filtered_projects AS (
        SELECT * FROM visible_projects
        WHERE ${statusFilter}
      ),
      summary AS (
        SELECT
          COUNT(*)::int AS total_projects,
          COALESCE(SUM(units), 0)::int AS total_units,
          COALESCE(SUM(dropped_units), 0)::int AS dropped_units,
          COALESCE(SUM(to_be_dropped_units), 0)::int AS to_be_dropped_units,
          COALESCE(SUM(not_started_units), 0)::int AS not_started_units,
          COALESCE(SUM(wip_units), 0)::int AS wip_units,
          COALESCE(SUM(completed_units), 0)::int AS completed_units,
          COALESCE(SUM(functional_units), 0)::int AS functional_units
        FROM visible_projects
      )
      SELECT
        (SELECT total_projects FROM summary) AS total_projects,
        (SELECT COUNT(*)::int FROM filtered_projects) AS filtered_total,
        jsonb_build_object(
          'totalProjects', summary.total_projects,
          'totalUnits', summary.total_units,
          'droppedUnits', summary.dropped_units,
          'toBeDroppedUnits', summary.to_be_dropped_units,
          'unitStatusCounts', jsonb_build_object(
            'Not Started', summary.not_started_units,
            'WIP', summary.wip_units,
            'Completed', summary.completed_units,
            'Functional', summary.functional_units
          )
        ) AS summary,
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'projectId', page.project_id,
                'projectName', page.project_name,
                'projectCode', page.project_code,
                'infrastructureType', page.infrastructure_type,
                'sector', page.sector_name,
                'projectType', page.project_type,
                'location', jsonb_build_object(
                  'place', page.place_name,
                  'district', page.district_name,
                  'state', page.state_name
                ),
                'yearOfApproval', page.year_of_approval,
                'sanctionedUnits', page.sanctioned_units,
                'totalCost', page.total_cost,
                'centralShare', page.central_share,
                'units', page.units,
                'updateableUnits', page.units,
                'droppedUnits', page.dropped_units,
                'toBeDroppedUnits', page.to_be_dropped_units,
                'unitStatusCounts', jsonb_build_object(
                  'Not Started', page.not_started_units,
                  'WIP', page.wip_units,
                  'Completed', page.completed_units,
                  'Functional', page.functional_units
                ),
                'progress', CASE
                  WHEN page.infrastructure_type = 'NON-INFRA' THEN jsonb_build_object(
                    'notStarted', page.not_started_units,
                    'workStarted', page.wip_units + page.completed_units + page.functional_units,
                    'completed', page.completed_units + page.functional_units,
                    'functional', page.functional_units,
                    'lastUpdatedAt', page.progress_updated_at,
                    'lastUpdatedBy', CASE
                      WHEN page.progress_updated_by_id IS NULL THEN NULL
                      ELSE jsonb_build_object(
                        'userId', page.progress_updated_by_id,
                        'name', page.progress_updated_by
                      )
                    END
                  )
                  ELSE NULL
                END,
                'progress', CASE
                  WHEN page.infrastructure_type = 'NON-INFRA' THEN jsonb_build_object(
                    'notStarted', page.not_started_units,
                    'workStarted', page.wip_units + page.completed_units + page.functional_units,
                    'completed', page.completed_units + page.functional_units,
                    'functional', page.functional_units,
                    'lastUpdatedAt', page.progress_updated_at,
                    'lastUpdatedBy', page.progress_updated_by
                  )
                  ELSE NULL
                END,
                'stage', page.stage,
                'canUpdateStatus', page.units > page.functional_units
              )
              ORDER BY page.project_name, page.project_id
            )
            FROM (
              SELECT *
              FROM filtered_projects
              ORDER BY project_name, project_id
              ${pageClause}
            ) page
          ),
          '[]'::jsonb
        ) AS data
      FROM summary
    `,
    {
      replacements,
      type: db.Sequelize.QueryTypes.SELECT,
      transaction,
    }
  );

  return {
    data: result.data,
    summary: result.summary,
    pagination: paginationDisabled
      ? null
      : {
          total: result.filtered_total,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(result.filtered_total / limitNum),
        },
  };
};

const getQprUnit = async (unitId, transaction, requireInfra = false) => {
  const unit = await db.projectUnitDetails.findOne({
    where: {
      Id: String(unitId || "").trim(),
      deletedAt: null,
      ...isNotDeleted,
    },
    transaction,
    ...(transaction ? { lock: transaction.LOCK.UPDATE } : {}),
  });

  if (!unit) throw createError("MSDP unit not found", 404);

  const project = await db.projects.findOne({
    where: {
      Id: unit.projectId,
      isPmjvk: 0,
      deletedAt: null,
      ...isNotDeleted,
    },
    attributes: ["Id", "infrastructureType"],
    transaction,
  });

  if (!project) throw createError("MSDP unit not found", 404);
  if (
    requireInfra &&
    String(project.infrastructureType || "").toLowerCase() !== "infra"
  ) {
    throw createError(
      "Use the non-infra project progress endpoint for this project",
      409
    );
  }
  return unit;
};

const getQprUnitHistory = async (unitId) => {
  const unit = await getQprUnit(unitId);
  const rows = await db.qprPhysicalStatusHistory.findAll({
    where: { unitId: unit.Id },
    order: [["changedAt", "ASC"], ["Id", "ASC"]],
  });
  const latest = rows.length ? rows[rows.length - 1] : null;

  return {
    unitId: unit.Id,
    physicalStatus: latest?.toStatus || getLegacyQprPhysicalStatus(unit),
    lastUpdatedAt: latest?.changedAt || null,
    lastUpdatedBy: latest
      ? { userId: latest.changedBy, name: latest.changedByName }
      : null,
    history: rows.map((row) => ({
      fromStatus: row.fromStatus,
      toStatus: row.toStatus,
      changedAt: row.changedAt,
      changedBy: {
        userId: row.changedBy,
        name: row.changedByName,
      },
    })),
  };
};

const updateQprPhysicalStatus = async ({ unitId, status, userId }) => {
  const requestedStatus = typeof status === "string" ? status.trim() : "";
  if (!QPR_PHYSICAL_STATUSES.includes(requestedStatus)) {
    throw createError(
      `status must be one of: ${QPR_PHYSICAL_STATUSES.join(", ")}`,
      400
    );
  }

  const actorId = String(userId || "").trim();
  if (!actorId) throw createError("Authenticated user is required", 401);

  return db.sequelize.transaction(async (transaction) => {
    const unit = await getQprUnit(unitId, transaction, true);
    if (!isQprUnitUpdatable(unit)) {
      throw createError(
        "Dropped or To Be Dropped units cannot have physical status updates",
        409
      );
    }

    const latest = await db.qprPhysicalStatusHistory.findOne({
      where: { unitId: unit.Id },
      order: [["changedAt", "DESC"], ["Id", "DESC"]],
      transaction,
    });
    const currentStatus =
      latest?.toStatus || getLegacyQprPhysicalStatus(unit);
    const transitionError = getStatusTransitionError(currentStatus, requestedStatus);
    if (transitionError) throw createError(transitionError, 409);

    const user = await db.users.findByPk(actorId, {
      attributes: ["Id", "firstName", "lastName", "name", "username"],
      transaction,
    });
    if (!user) throw createError("Authenticated user not found", 401);

    const changedByName =
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
      user.name ||
      user.username ||
      user.Id;

    const history = await db.qprPhysicalStatusHistory.create(
      {
        unitId: unit.Id,
        fromStatus: currentStatus,
        toStatus: requestedStatus,
        changedBy: user.Id,
        changedByName,
      },
      { transaction }
    );

    return {
      unitId: unit.Id,
      fromStatus: currentStatus,
      physicalStatus: history.toStatus,
      lastUpdatedAt: history.changedAt,
      lastUpdatedBy: {
        userId: history.changedBy,
        name: history.changedByName,
      },
    };
  });
};

const updateQprPhysicalStatuses = async ({ unitIds, status, userId }) => {
  const requestedStatus = typeof status === "string" ? status.trim() : "";
  if (!QPR_PHYSICAL_STATUSES.includes(requestedStatus)) {
    throw createError(
      `status must be one of: ${QPR_PHYSICAL_STATUSES.join(", ")}`,
      400
    );
  }

  if (!Array.isArray(unitIds) || unitIds.length === 0 || unitIds.length > 100) {
    throw createError("unitIds must contain between 1 and 100 unit IDs", 400);
  }
  const normalizedIds = unitIds.map((id) => String(id || "").trim());
  if (normalizedIds.some((id) => !id) || new Set(normalizedIds).size !== normalizedIds.length) {
    throw createError("unitIds must be non-empty and unique", 400);
  }

  const actorId = String(userId || "").trim();
  if (!actorId) throw createError("Authenticated user is required", 401);

  return db.sequelize.transaction(async (transaction) => {
    const units = await db.projectUnitDetails.findAll({
      where: {
        Id: { [Op.in]: normalizedIds },
        deletedAt: null,
        ...isNotDeleted,
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (units.length !== normalizedIds.length) {
      throw createError("One or more MSDP units were not found", 404);
    }

    const projectIds = [...new Set(units.map((unit) => unit.projectId))];
    const projects = await db.projects.findAll({
      where: {
        Id: { [Op.in]: projectIds },
        isPmjvk: 0,
        infrastructureType: { [Op.iLike]: "infra" },
        deletedAt: null,
        ...isNotDeleted,
      },
      attributes: ["Id"],
      transaction,
    });
    const eligibleProjectIds = new Set(projects.map((project) => project.Id));
    if (units.some((unit) => !eligibleProjectIds.has(unit.projectId))) {
      throw createError(
        "Bulk physical-status updates are only available for Infra MSDP projects",
        409
      );
    }
    if (units.some((unit) => !isQprUnitUpdatable(unit))) {
      throw createError(
        "Dropped or To Be Dropped units cannot have physical status updates",
        409
      );
    }

    const user = await db.users.findByPk(actorId, {
      attributes: ["Id", "firstName", "lastName", "name", "username"],
      transaction,
    });
    if (!user) throw createError("Authenticated user not found", 401);

    const latestRows = await db.qprPhysicalStatusHistory.findAll({
      where: { unitId: { [Op.in]: normalizedIds } },
      order: [["changedAt", "DESC"], ["Id", "DESC"]],
      transaction,
    });
    const latestByUnit = mapLatestStatusByUnit(latestRows);
    const updates = units.map((unit) => {
      const currentStatus =
        latestByUnit.get(unit.Id)?.toStatus ||
        getLegacyQprPhysicalStatus(unit);
      const transitionError = getStatusTransitionError(
        currentStatus,
        requestedStatus
      );
      if (transitionError) {
        throw createError(
          `Unit ${unit.unitCode || unit.Id}: ${transitionError}`,
          409
        );
      }
      return {
        unitId: unit.Id,
        fromStatus: currentStatus,
        toStatus: requestedStatus,
        changedBy: user.Id,
        changedByName:
          [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
          user.name ||
          user.username ||
          user.Id,
      };
    });

    const historyRows = await db.qprPhysicalStatusHistory.bulkCreate(updates, {
      transaction,
      returning: true,
    });

    return {
      updatedCount: historyRows.length,
      items: historyRows.map((history) => ({
        unitId: history.unitId,
        fromStatus: history.fromStatus,
        physicalStatus: history.toStatus,
        lastUpdatedAt: history.changedAt,
        lastUpdatedBy: {
          userId: history.changedBy,
          name: history.changedByName,
        },
      })),
    };
  });
};

const updateQprNonInfraProgress = async ({
  projectId,
  progress,
  userId,
}) => {
  const projectKey = String(projectId || "").trim();
  if (!projectKey) throw createError("projectId is required", 400);

  const actorId = String(userId || "").trim();
  if (!actorId) throw createError("Authenticated user is required", 401);

  const next = {
    notStarted: progress?.notStarted,
    workStarted: progress?.workStarted,
    completed: progress?.completed,
    functional: progress?.functional,
  };

  return db.sequelize.transaction(async (transaction) => {
    const project = await db.projects.findOne({
      where: {
        Id: projectKey,
        isPmjvk: 0,
        infrastructureType: { [Op.iLike]: "non-infra" },
        deletedAt: null,
        ...isNotDeleted,
      },
      attributes: ["Id"],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!project) {
      throw createError("Non-infra MSDP project not found", 404);
    }

    const summary = await listQprProjects({
      projectId: project.Id,
      page: 1,
      limit: 1,
      transaction,
    });
    const projectSummary = summary.data[0];
    if (!projectSummary) {
      throw createError("Non-infra project progress could not be loaded", 404);
    }

    const previous =
      projectSummary.progress ||
      getCumulativeProgress(projectSummary.unitStatusCounts);
    const validationError = getProgressUpdateError(
      previous,
      next,
      projectSummary.updateableUnits
    );
    if (validationError) throw createError(validationError, 400);

    const user = await db.users.findByPk(actorId, {
      attributes: ["Id", "firstName", "lastName", "name", "username"],
      transaction,
    });
    if (!user) throw createError("Authenticated user not found", 401);

    const updatedByName =
      [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
      user.name ||
      user.username ||
      user.Id;
    const record = await db.qprNonInfraProgressHistory.create(
      {
        projectId: project.Id,
        ...next,
        updatedBy: user.Id,
        updatedByName,
      },
      { transaction }
    );

    return {
      projectId: project.Id,
      progress: next,
      unitStatusCounts: {
        "Not Started": next.notStarted,
        WIP: next.workStarted - next.completed,
        Completed: next.completed - next.functional,
        Functional: next.functional,
      },
      lastUpdatedAt: record.updatedAt,
      lastUpdatedBy: {
        userId: record.updatedBy,
        name: record.updatedByName,
      },
    };
  });
};

module.exports = {
  listQprUnits,
  listQprProjects,
  getQprUnitHistory,
  updateQprPhysicalStatus,
  updateQprPhysicalStatuses,
  updateQprNonInfraProgress,
};
