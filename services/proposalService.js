const db = require("../models");
const {
  STATUS,
  STATUS_ORDER,
  LEVEL,
  LEVEL_ROLE_NAMES,
  CGO_DISTRICT_ROLE_NAMES,
  CGO_STATE_ROLE_NAMES,
  CREATOR,
  CREATOR_ROLE_NAMES,
  normalizeStatusName,
  getVisibleStatuses,
  getStatusLabelForLevel,
  getAllowedTransitions,
} = require("../utils/proposalStatus");

const { Op } = db.Sequelize;

const SORT_KEYS = ["createdAt", "projectName", "projectUniqueId"];
const SORT_ORDERS = ["ASC", "DESC"];

/**
 * A CGO proposal is a central-infrastructure proposal with at least one unit
 * owned by a non-state organisation. ILIKE is case-insensitive, so one
 * NOT ILIKE 'state' covers State / state / STATE.
 */
const CGO_PROPOSAL_SQL = `("projects"."infrastructureType" ILIKE 'central' AND EXISTS (
  SELECT 1 FROM "projectUnitDetails" pud
  WHERE pud."projectId" = "projects"."Id"
    AND pud."organization" IS NOT NULL
    AND pud."organization" <> ''
    AND pud."organization" NOT ILIKE 'state'
))`;

const UNIT_BLOCK_NAME_SQL = `(SELECT b."name" FROM "projectUnitDetails" pud
  JOIN "blocks" b ON pud."blockId" = b."Id"
  WHERE pud."projectId" = "projects"."Id"
    AND (pud."isDeleted" = 0 OR pud."isDeleted" IS NULL)
    AND pud."blockId" IS NOT NULL
  LIMIT 1)`;

const UNIT_BLOCK_ID_SQL = `(SELECT pud."blockId" FROM "projectUnitDetails" pud
  WHERE pud."projectId" = "projects"."Id"
    AND (pud."isDeleted" = 0 OR pud."isDeleted" IS NULL)
    AND pud."blockId" IS NOT NULL
  LIMIT 1)`;

const UNIT_PROJECT_NAME_SQL = `(SELECT NULLIF(BTRIM(pud."titleOrProjectName"), '')
  FROM "projectUnitDetails" pud
  WHERE pud."projectId" = "projects"."Id"
    AND (pud."isDeleted" = 0 OR pud."isDeleted" IS NULL)
    AND NULLIF(BTRIM(pud."titleOrProjectName"), '') IS NOT NULL
  LIMIT 1)`;

const UNIT_CREATED_BY_SQL = `(SELECT NULLIF(BTRIM(pud."createdBy"), '')
  FROM "projectUnitDetails" pud
  WHERE pud."projectId" = "projects"."Id"
    AND (pud."isDeleted" = 0 OR pud."isDeleted" IS NULL)
    AND NULLIF(BTRIM(pud."createdBy"), '') IS NOT NULL
  LIMIT 1)`;

const CREATED_BY_NAME_SQL = `(SELECT COALESCE(
    NULLIF(BTRIM(u."name"), ''),
    NULLIF(BTRIM(CONCAT_WS(' ', u."firstName", u."lastName")), ''),
    NULLIF(BTRIM(u."username"), '')
  )
  FROM users u
  WHERE u."Id" = COALESCE(NULLIF(BTRIM("projects"."createdBy"), ''), ${UNIT_CREATED_BY_SQL})
  LIMIT 1)`;

const NEVER_MATCH = () => db.sequelize.literal("1 = 0");
const isCgoProposal = () => db.sequelize.literal(CGO_PROPOSAL_SQL);
const isNotCgoProposal = () => db.sequelize.literal(`NOT ${CGO_PROPOSAL_SQL}`);

const ROLE_NAME_TO_CREATOR = Object.entries(CREATOR_ROLE_NAMES).reduce(
  (acc, [creator, roleNames]) => {
    roleNames.forEach((roleName) => {
      acc[roleName] = creator;
    });
    return acc;
  },
  {}
);

const badRequest = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

const parseIdList = (value) => {
  if (value == null || value === "") return [];
  const raw = Array.isArray(value) ? value : String(value).split(",");
  return [...new Set(raw.map((item) => String(item).trim()).filter(Boolean))];
};

const parseYear = (year) => {
  if (year == null || year === "") return null;
  const yearNum = parseInt(year, 10);
  if (!Number.isInteger(yearNum) || yearNum < 1900 || yearNum > 2100) {
    throw badRequest("Invalid year. Expected a 4-digit year.");
  }
  return yearNum;
};

const formatCreatedDate = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
};

const resolveActor = async (actorId) => {
  const user = actorId
    ? await db.users.findByPk(actorId, {
        attributes: ["Id", "stateId", "districtId", "cgoId"],
        include: [{ model: db.roles, as: "role", attributes: ["name"] }],
      })
    : null;

  const roleName = user?.role?.name || null;
  const matched = Object.entries(LEVEL_ROLE_NAMES).find(([, names]) =>
    names.includes(roleName)
  );

  return {
    level: matched ? matched[0] : LEVEL.MINISTRY,
    roleName,
    stateId: user?.stateId || null,
    districtId: user?.districtId || null,
    cgoId: user?.cgoId || null,
  };
};

/** refStatuses keyed by normalized name and by Id. */
const loadStatusMaster = async () => {
  const rows = await db.refStatuses.findAll({
    attributes: ["Id", "name"],
    raw: true,
  });

  const idByName = new Map();
  const nameById = new Map();
  for (const row of rows) {
    const name = normalizeStatusName(row.name);
    if (!idByName.has(name)) idByName.set(name, row.Id);
    nameById.set(row.Id, name);
  }
  return { idByName, nameById };
};

/** Role ids per creator bucket (District / Implementing Agency / State / CGO). */
const loadCreatorRoleIds = async () => {
  const roles = await db.roles.findAll({
    attributes: ["Id", "name"],
    where: { name: { [Op.in]: Object.values(CREATOR_ROLE_NAMES).flat() } },
    raw: true,
  });

  const byCreator = Object.fromEntries(
    Object.keys(CREATOR_ROLE_NAMES).map((creator) => [creator, []])
  );
  for (const role of roles) {
    const creator = ROLE_NAME_TO_CREATOR[role.name];
    if (creator) byCreator[creator].push(role.Id);
  }
  return byCreator;
};

const statusIdsFor = (master, statusNames) =>
  statusNames.map((name) => master.idByName.get(name)).filter(Boolean);

const createdByRoleIn = (roleIds) =>
  roleIds.length > 0 ? { createdByRole: { [Op.in]: roleIds } } : NEVER_MATCH();

/**
 * Who sees what. Every rule fails closed: an actor missing the state /
 * district / CGO it is scoped by sees nothing rather than everything.
 *
 *  - Ministry: every geography, ministry-stage statuses only.
 *  - Line Ministry: proposals sent to it.
 *  - State: non-CGO proposals of its state; drafts only when State-created.
 *  - Implementing Agency: its own non-CGO proposals across its state.
 *  - District: its district's non-CGO proposals raised by district roles
 *    (rows migrated without a creator role count as district-raised).
 *  - CGO: CGO proposals of its own CGO, narrowed to district / state for
 *    CGO district / state officers.
 */
const buildScopeConditions = (actor, master, creatorRoleIds) => {
  const visibleIds = statusIdsFor(master, getVisibleStatuses(actor.level));
  if (visibleIds.length === 0) return [NEVER_MATCH()];

  const statusIn = (ids) =>
    ids.length > 0 ? { refStatusId: { [Op.in]: ids } } : NEVER_MATCH();

  switch (actor.level) {
    case LEVEL.MINISTRY:
    case LEVEL.LINE_MINISTRY:
      return [statusIn(visibleIds)];

    case LEVEL.STATE: {
      if (!actor.stateId) return [NEVER_MATCH()];
      const draftId = master.idByName.get(STATUS.DRAFT);
      const nonDraftIds = visibleIds.filter((id) => id !== draftId);
      const statusRule = [statusIn(nonDraftIds)];
      if (draftId) {
        statusRule.push({
          [Op.and]: [
            { refStatusId: draftId },
            createdByRoleIn(creatorRoleIds[CREATOR.STATE]),
          ],
        });
      }
      return [
        { stateId: actor.stateId },
        isNotCgoProposal(),
        { [Op.or]: statusRule },
      ];
    }

    case LEVEL.IMPLEMENTING_AGENCY:
      if (!actor.stateId) return [NEVER_MATCH()];
      return [
        { stateId: actor.stateId },
        isNotCgoProposal(),
        createdByRoleIn(creatorRoleIds[CREATOR.IMPLEMENTING_AGENCY]),
        statusIn(visibleIds),
      ];

    case LEVEL.DISTRICT: {
      if (!actor.districtId) return [NEVER_MATCH()];
      const districtRoleIds = creatorRoleIds[CREATOR.DISTRICT];
      return [
        { districtId: actor.districtId },
        isNotCgoProposal(),
        {
          [Op.or]: [
            ...(districtRoleIds.length > 0
              ? [{ createdByRole: { [Op.in]: districtRoleIds } }]
              : []),
            { createdByRole: null },
          ],
        },
        statusIn(visibleIds),
      ];
    }

    case LEVEL.CGO: {
      if (!actor.cgoId) return [NEVER_MATCH()];
      const conditions = [
        { cgoId: actor.cgoId },
        isCgoProposal(),
        statusIn(visibleIds),
      ];
      if (CGO_DISTRICT_ROLE_NAMES.includes(actor.roleName)) {
        conditions.push(
          actor.districtId ? { districtId: actor.districtId } : NEVER_MATCH()
        );
      } else if (CGO_STATE_ROLE_NAMES.includes(actor.roleName)) {
        conditions.push(actor.stateId ? { stateId: actor.stateId } : NEVER_MATCH());
      }
      return conditions;
    }

    default:
      return [NEVER_MATCH()];
  }
};

const buildCreatedByCondition = (createdBy, creatorRoleIds) => {
  const creators = parseIdList(createdBy);
  if (creators.length === 0) return null;

  const allowed = Object.values(CREATOR);
  const invalid = creators.filter((creator) => !allowed.includes(creator));
  if (invalid.length > 0) {
    throw badRequest(`Invalid createdBy. Allowed values: ${allowed.join(", ")}`);
  }

  return {
    [Op.or]: creators.map((creator) =>
      creator === CREATOR.CGO
        ? isCgoProposal()
        : createdByRoleIn(creatorRoleIds[creator])
    ),
  };
};

const buildStatusFilterCondition = (statusId, actor, master) => {
  const requestedIds = parseIdList(statusId);
  if (requestedIds.length === 0) return null;

  const unknown = requestedIds.filter((id) => !master.nameById.has(id));
  if (unknown.length > 0) {
    throw badRequest(`Invalid statusId: ${unknown.join(", ")}. Not found in refStatuses.`);
  }

  const visibleIds = new Set(statusIdsFor(master, getVisibleStatuses(actor.level)));
  const effectiveIds = requestedIds.filter((id) => visibleIds.has(id));
  return effectiveIds.length > 0
    ? { refStatusId: { [Op.in]: effectiveIds } }
    : NEVER_MATCH();
};

const buildFilterConditions = (
  { search, stateId, districtId, blockId, cgoId, statusId, createdBy, createdByRole, year, yearId },
  actor,
  master,
  creatorRoleIds
) => {
  const conditions = [];

  const term = String(search || "").trim();
  if (term) {
    const pattern = `%${term}%`;
    conditions.push({
      [Op.or]: [
        { projectName: { [Op.iLike]: pattern } },
        { projectUniqueId: { [Op.iLike]: pattern } },
        db.sequelize.literal(
          `EXISTS (
            SELECT 1 FROM "projectUnitDetails" pud
            WHERE pud."projectId" = "projects"."Id"
              AND (pud."isDeleted" = 0 OR pud."isDeleted" IS NULL)
              AND pud."titleOrProjectName" ILIKE ${db.sequelize.escape(pattern)}
          )`
        ),
      ],
    });
  }

  const stateIds = parseIdList(stateId);
  if (stateIds.length > 0) conditions.push({ stateId: { [Op.in]: stateIds } });

  const districtIds = parseIdList(districtId);
  if (districtIds.length > 0) conditions.push({ districtId: { [Op.in]: districtIds } });

  if (blockId) {
    conditions.push({
      [Op.or]: [
        { blockId },
        db.sequelize.literal(
          `EXISTS (
            SELECT 1 FROM "projectUnitDetails" pud
            WHERE pud."projectId" = "projects"."Id"
              AND pud."blockId" = ${db.sequelize.escape(blockId)}
              AND (pud."isDeleted" = 0 OR pud."isDeleted" IS NULL)
          )`
        ),
      ],
    });
  }

  const cgoIds = parseIdList(cgoId);
  if (cgoIds.length > 0) {
    conditions.push({ cgoId: { [Op.in]: cgoIds } }, isCgoProposal());
  }

  const statusCondition = buildStatusFilterCondition(statusId, actor, master);
  if (statusCondition) conditions.push(statusCondition);

  const createdByCondition = buildCreatedByCondition(createdBy, creatorRoleIds);
  if (createdByCondition) conditions.push(createdByCondition);

  const createdByRoleIds = parseIdList(createdByRole);
  if (createdByRoleIds.length > 0) {
    conditions.push({ createdByRole: { [Op.in]: createdByRoleIds } });
  }

  if (yearId) conditions.push({ yearApproval: yearId });

  const yearNum = parseYear(year);
  if (yearNum != null) {
    conditions.push(
      db.sequelize.literal(
        `EXTRACT(YEAR FROM ("projects"."createdAt" AT TIME ZONE 'Asia/Kolkata')) = ${yearNum}`
      )
    );
  }

  return conditions;
};

/** Approved projects are live projects, not proposals still in the workflow. */
const excludeApprovedStatus = (master) => {
  const approvedId = master.idByName.get(STATUS.APPROVED);
  if (!approvedId) return [];
  return [
    {
      [Op.or]: [{ refStatusId: null }, { refStatusId: { [Op.ne]: approvedId } }],
    },
  ];
};

const getSummary = async (where, actor, master) => {
  const rows = await db.projects.findAll({
    attributes: [
      "refStatusId",
      [db.sequelize.fn("COUNT", db.sequelize.col("projects.Id")), "count"],
    ],
    where,
    group: ["projects.refStatusId"],
    raw: true,
  });

  const summary = { byStatus: [] };
  const byLabel = new Map();

  for (const row of rows) {
    const count = Number(row.count) || 0;
    const statusName = master.nameById.get(row.refStatusId) || null;
    const label = getStatusLabelForLevel(actor.level, statusName);
    if (!label) continue;

    const bucket = byLabel.get(label) || { status: label, statusIds: [], count: 0 };
    bucket.statusIds.push(row.refStatusId);
    bucket.count += count;
    byLabel.set(label, bucket);
  }

  summary.byStatus = [...byLabel.values()].sort((a, b) => b.count - a.count);
  return summary;
};

const firstText = (...values) => {
  for (const value of values) {
    const text = value == null ? "" : String(value).trim();
    if (text) return text;
  }
  return null;
};

const toListRow = (project, actor, master) => {
  const plain = project.get({ plain: true });
  const statusName = master.nameById.get(plain.refStatusId) || null;

  return {
    id: plain.Id,
      proposalNo: plain.projectUniqueId || null,
      projectName: firstText(plain.projectName, plain.unitProjectName),
    stateId: plain.stateId || null,
    stateName: plain.state?.name || null,
    districtId: plain.districtId || null,
    districtName: plain.district?.name || null,
    blockId: plain.blockId || plain.unitBlockId || null,
    blockName: plain.block?.name || plain.unitBlockName || null,
    cgoId: plain.cgoId || null,
    cgoName: plain.cgo?.name || null,
    isCgoProposal: Boolean(plain.isCgoProposal),
    statusId: plain.refStatusId || null,
    status: getStatusLabelForLevel(actor.level, statusName),
    batchId: plain.batchId || null,
    isBundled: Boolean(plain.batchId),
    createdDate: formatCreatedDate(plain.createdAt),
    createdAt: plain.createdAt || null,
      createdByRole: plain.createdByRole || null,
      createdBy: firstText(plain.createdByName, plain.createdBy, plain.unitCreatedBy),
    allowedActions: getAllowedTransitions(statusName, actor.level).map(
      (transition) => transition.action
    ),
  };
};

const listProposals = async ({
  actorId,
  search = "",
  page = 1,
  limit = 10,
  stateId = null,
  districtId = null,
  blockId = null,
  cgoId = null,
  statusId = null,
  createdBy = null,
  createdByRole = null,
  year = null,
  yearId = null,
  sortKey = "createdAt",
  sortOrder = "DESC",
}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 10);
  const resolvedSortKey = sortKey || "createdAt";
  const resolvedSortOrder = String(sortOrder || "DESC").toUpperCase();

  if (!SORT_KEYS.includes(resolvedSortKey)) {
    throw badRequest(`Invalid sortKey. Allowed values: ${SORT_KEYS.join(", ")}`);
  }
  if (!SORT_ORDERS.includes(resolvedSortOrder)) {
    throw badRequest(`Invalid sortOrder. Allowed values: ${SORT_ORDERS.join(", ")}`);
  }

  const [actor, master, creatorRoleIds] = await Promise.all([
    resolveActor(actorId),
    loadStatusMaster(),
    loadCreatorRoleIds(),
  ]);

  const where = {
    isProposal: true,
    [Op.and]: [
      ...buildScopeConditions(actor, master, creatorRoleIds),
      ...buildFilterConditions(
        { search, stateId, districtId, blockId, cgoId, statusId, createdBy, createdByRole, year, yearId },
        actor,
        master,
        creatorRoleIds
      ),
      ...excludeApprovedStatus(master),
    ],
  };

  const [summary, result] = await Promise.all([
    getSummary(where, actor, master),
    db.projects.findAndCountAll({
      attributes: [
        "Id",
        "projectUniqueId",
        "projectName",
        "refStatusId",
        "batchId",
        "cgoId",
        "createdAt",
        "createdBy",
        "createdByRole",
        "stateId",
        "districtId",
        "blockId",
        [db.sequelize.literal(UNIT_BLOCK_NAME_SQL), "unitBlockName"],
        [db.sequelize.literal(UNIT_BLOCK_ID_SQL), "unitBlockId"],
        [db.sequelize.literal(UNIT_PROJECT_NAME_SQL), "unitProjectName"],
        [db.sequelize.literal(UNIT_CREATED_BY_SQL), "unitCreatedBy"],
        [db.sequelize.literal(CREATED_BY_NAME_SQL), "createdByName"],
        [db.sequelize.literal(CGO_PROPOSAL_SQL), "isCgoProposal"],
      ],
      where,
      include: [
        { model: db.states, as: "state", attributes: ["Id", "name"], required: false },
        { model: db.districts, as: "district", attributes: ["Id", "name"], required: false },
        { model: db.blocks, as: "block", attributes: ["Id", "name"], required: false },
        { model: db.cgos, as: "cgo", attributes: ["Id", "name"], required: false },
      ],
      order: [
        [
          resolvedSortKey === "projectName"
            ? db.sequelize.literal(
                `COALESCE(NULLIF(BTRIM("projects"."projectName"), ''), ${UNIT_PROJECT_NAME_SQL})`
              )
            : resolvedSortKey,
          resolvedSortOrder,
        ],
      ],
      limit: limitNum,
      offset: (pageNum - 1) * limitNum,
      distinct: true,
    }),
  ]);

  return {
    viewerLevel: actor.level,
    summary,
    data: result.rows.map((project) => toListRow(project, actor, master)),
    page: pageNum,
    limit: limitNum,
    total: result.count,
    totalPages: Math.ceil(result.count / limitNum),
  };
};

/**
 * Status filter options for the caller's level, in workflow order. Statuses
 * that share a label for this level (e.g. "At Ministry") collapse into one
 * option carrying every underlying refStatusId.
 */
const getProposalStatuses = async (actorId) => {
  const [actor, master] = await Promise.all([
    resolveActor(actorId),
    loadStatusMaster(),
  ]);

  const visible = new Set(getVisibleStatuses(actor.level));
  const options = [];
  const byLabel = new Map();

  for (const statusName of STATUS_ORDER) {
    if (statusName === STATUS.APPROVED || !visible.has(statusName)) continue;
    const statusId = master.idByName.get(statusName);
    if (!statusId) continue;

    const label = getStatusLabelForLevel(actor.level, statusName);
    const existing = byLabel.get(label);
    if (existing) {
      existing.statusIds.push(statusId);
      existing.id = null;
      existing.isGrouped = true;
      continue;
    }

    const option = { id: statusId, label, statusIds: [statusId], isGrouped: false };
    byLabel.set(label, option);
    options.push(option);
  }

  return { viewerLevel: actor.level, statuses: options };
};

module.exports = {
  listProposals,
  getProposalStatuses,
};
