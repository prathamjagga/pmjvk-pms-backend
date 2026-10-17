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
  VIEW_MATRIX,
  getVisibleStatuses,
  getStatusLabelForLevel,
  getAllowedTransitions,
} = require("../utils/proposalStatus");

const { div, toFixedNumber } = require("../utils/decimalMath");

const { Op } = db.Sequelize;

const SORT_KEYS = ["createdAt", "projectName", "projectUniqueId"];
const SORT_ORDERS = ["ASC", "DESC"];

/**
 * A CGO proposal is a central-infrastructure proposal with at least one unit
 * owned by a non-state organisation. ILIKE is case-insensitive, so one
 * NOT ILIKE 'state' covers State / state / STATE.
 */
const cgoProposalSql = (alias = "projects") => `("${alias}"."infrastructureType" ILIKE 'central' AND EXISTS (
  SELECT 1 FROM "projectUnitDetails" pud
  WHERE pud."projectId" = "${alias}"."Id"
    AND pud."organization" IS NOT NULL
    AND pud."organization" <> ''
    AND pud."organization" NOT ILIKE 'state'
))`;

const CGO_PROPOSAL_SQL = cgoProposalSql();

/**
 * Ministry State / CGO summary columns, in the order shown on the page.
 * Approved projects are live projects and are left off this screen.
 */
const MINISTRY_SUMMARY_STATUSES = [
  { key: "submittedToMinistry", status: STATUS.SUBMITTED_TO_MINISTRY },
  { key: "sentToLineMinistry", status: STATUS.SENT_TO_LINE_MINISTRY },
  { key: "recommendedForSc", status: STATUS.RECOMMENDED_FOR_SC },
  { key: "notRecommendedForSc", status: STATUS.NOT_RECOMMENDED_FOR_SC },
  { key: "recommendedBySc", status: STATUS.RECOMMENDED_BY_SC },
  { key: "notRecommendedBySc", status: STATUS.NOT_RECOMMENDED_BY_SC },
  { key: "returnedBySc", status: STATUS.RETURNED_BY_SC },
  { key: "notRecommendedByEc", status: STATUS.NOT_RECOMMENDED_BY_EC },
  { key: "returnedByEc", status: STATUS.RETURNED_BY_EC },
];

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

const CREATOR_USER_ID_SQL = `COALESCE(NULLIF(BTRIM("projects"."createdBy"), ''), ${UNIT_CREATED_BY_SQL})`;

const CREATED_BY_NAME_SQL = `(SELECT COALESCE(
    NULLIF(BTRIM(u."name"), ''),
    NULLIF(BTRIM(CONCAT_WS(' ', u."firstName", u."lastName")), ''),
    NULLIF(BTRIM(u."username"), '')
  )
  FROM users u
  WHERE u."Id" = ${CREATOR_USER_ID_SQL}
  LIMIT 1)`;

const CREATED_BY_USER_ROLE_SQL = `(SELECT r."name"
  FROM users u
  JOIN roles r ON r."Id" = u."roleId"
  WHERE u."Id" = ${CREATOR_USER_ID_SQL}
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

const forbidden = (message) => {
  const error = new Error(message);
  error.statusCode = 403;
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

/**
 * projects.createdByRole is empty on migrated rows. The creator's role is then
 * the role of the user stored in projects.createdBy.
 */
const EFFECTIVE_CREATOR_ROLE_SQL = `COALESCE(
  NULLIF(BTRIM("projects"."createdByRole"), ''),
  (
    SELECT u."roleId"
    FROM users u
    WHERE u."Id" = NULLIF(BTRIM("projects"."createdBy"), '')
    LIMIT 1
  )
)`;

const roleIdList = (roleIds) => roleIds.map((id) => db.sequelize.escape(id)).join(", ");

const createdByRoleIn = (roleIds) =>
  roleIds.length > 0
    ? db.sequelize.literal(`(${EFFECTIVE_CREATOR_ROLE_SQL}) IN (${roleIdList(roleIds)})`)
    : NEVER_MATCH();

const effectiveCreatorRoleUnknown = () =>
  db.sequelize.literal(`(${EFFECTIVE_CREATOR_ROLE_SQL}) IS NULL`);

/**
 * Who sees what. Every rule fails closed: an actor missing the state /
 * district / CGO it is scoped by sees nothing rather than everything.
 *
 *  - Ministry: every geography, ministry-stage statuses only.
 *  - Line Ministry: proposals sent to it.
 *  - State: non-CGO proposals of its state; drafts only when State-created.
 *  - Implementing Agency: its own non-CGO proposals across its state.
 *  - District: its own non-CGO proposals. A State-created proposal in the
 *    district is view-only once it leaves Draft. Draft stays with its creator.
 *    A row with no creator role and no createdBy user still counts as district.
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
      const draftId = master.idByName.get(STATUS.DRAFT);
      const stateViewIds = visibleIds.filter((id) => id !== draftId);
      const ownOrUnknown = {
        [Op.and]: [
          {
            [Op.or]: [
              createdByRoleIn(creatorRoleIds[CREATOR.DISTRICT]),
              effectiveCreatorRoleUnknown(),
            ],
          },
          statusIn(visibleIds),
        ],
      };
      const stateCreatedViewOnly =
        stateViewIds.length > 0
          ? {
              [Op.and]: [
                createdByRoleIn(creatorRoleIds[CREATOR.STATE]),
                { refStatusId: { [Op.in]: stateViewIds } },
              ],
            }
          : NEVER_MATCH();

      return [
        { districtId: actor.districtId },
        isNotCgoProposal(),
        { [Op.or]: [ownOrUnknown, stateCreatedViewOnly] },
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

const LEGACY_NULL_PREFIX = "LEGACY_NULL_";

const formatProposalNo = (value) => {
  const text = value == null ? "" : String(value).trim();
  if (!text) return null;
  if (text.startsWith(LEGACY_NULL_PREFIX)) {
    return text.slice(LEGACY_NULL_PREFIX.length) || null;
  }
  return text;
};

const firstText = (...values) => {
  for (const value of values) {
    const text = value == null ? "" : String(value).trim();
    if (text) return text;
  }
  return null;
};

const isStateCreatedRow = (value) => value === true || value === "t" || value === 1;

const toListRow = (project, actor, master) => {
  const plain = project.get({ plain: true });
  const statusName = master.nameById.get(plain.refStatusId) || null;
  const stateCreated = isStateCreatedRow(plain.isStateCreated);
  const viewOnly = actor.level === LEVEL.DISTRICT && stateCreated;
  let allowedActions = viewOnly
    ? []
    : getAllowedTransitions(statusName, actor.level).map((transition) => transition.action);

  if (actor.level === LEVEL.STATE && stateCreated) {
    allowedActions = allowedActions.filter((action) => action !== "RETURN_TO_CREATOR");
  }

  return {
    id: plain.Id,
      proposalNo: formatProposalNo(plain.projectUniqueId),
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
      createdByRole: plain.createdByUserRole || null,
      createdBy: firstText(plain.createdByName, plain.createdBy, plain.unitCreatedBy),
    viewOnly,
    allowedActions,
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
      { [Op.or]: [{ isDeleted: null }, { isDeleted: 0 }] },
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
        [
          createdByRoleIn(creatorRoleIds[CREATOR.STATE]),
          "isStateCreated",
        ],
        [db.sequelize.literal(CREATED_BY_NAME_SQL), "createdByName"],
        [db.sequelize.literal(CREATED_BY_USER_ROLE_SQL), "createdByUserRole"],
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

const parseIsoDate = (value, label) => {
  if (value == null || value === "") return null;
  const text = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(new Date(`${text}T00:00:00Z`).getTime())) {
    throw badRequest(`Invalid ${label}. Expected YYYY-MM-DD.`);
  }
  return text;
};

const likePattern = (search) => {
  const term = String(search || "").trim();
  if (!term) return null;
  return `%${term.replace(/[\\%_]/g, "\\$&")}%`;
};

const costAmounts = (lakhs) => ({
  amountLakhs: toFixedNumber(lakhs || 0, 2),
  amountCrore: toFixedNumber(div(lakhs || 0, 100), 2),
});

const statusMeta = (master) =>
  MINISTRY_SUMMARY_STATUSES.map(({ key, status }) => ({
    key,
    status,
    label: VIEW_MATRIX[LEVEL.MINISTRY][status],
    statusId: master.idByName.get(status) || null,
  }));

const statusCells = (row, metas) =>
  metas.map((meta) => ({
    key: meta.key,
    label: meta.label,
    statusId: meta.statusId,
    count: Number(row?.[`${meta.key}Count`]) || 0,
    ...costAmounts(row?.[`${meta.key}Amount`]),
  }));

const emptyStatusCells = (metas) => statusCells(null, metas);

/**
 * Date the proposal reached the ministry. Status-log time is authoritative;
 * createdAt covers proposals that arrived before logs were written.
 */
const SUBMITTED_AT_SQL = `COALESCE(
  (
    SELECT MIN(l."createdAt")
    FROM "proposalStatusLogs" l
    WHERE l."proposalId" = p."Id"
      AND l."newRefStatusId" = :submittedStatusId
  ),
  p."createdAt"
) AT TIME ZONE 'Asia/Kolkata'`;

const statusAggregateSql = (alias) =>
  MINISTRY_SUMMARY_STATUSES.map(
    ({ key }) => `
      COUNT(*) FILTER (WHERE ${alias}."refStatusId" = :${key}StatusId)::int AS "${key}Count",
      COALESCE(SUM(${alias}."amountLakhs") FILTER (WHERE ${alias}."refStatusId" = :${key}StatusId), 0)::float8 AS "${key}Amount"`
  ).join(",");

const buildMinistrySummaryScope = ({ sectorIds, yearIds, submittedDateFrom, submittedDateTo, searchPattern }, metas) => {
  const replacements = {};
  const where = [
    `p."isProposal" = true`,
    `(p."isDeleted" IS NULL OR p."isDeleted" = 0)`,
    `p."refStatusId" IN (:statusIds)`,
  ];

  replacements.statusIds = metas.map((meta) => meta.statusId).filter(Boolean);
  for (const meta of metas) {
    replacements[`${meta.key}StatusId`] = meta.statusId || "";
  }

  if (sectorIds.length > 0) {
    replacements.sectorIds = sectorIds;
    where.push(`p."sectorId" IN (:sectorIds)`);
  }
  if (yearIds.length > 0) {
    replacements.yearIds = yearIds;
    where.push(`p."yearApproval" IN (:yearIds)`);
  }
  if (submittedDateFrom || submittedDateTo) {
    replacements.submittedStatusId = metas.find((meta) => meta.status === STATUS.SUBMITTED_TO_MINISTRY)?.statusId || "";
  }
  if (submittedDateFrom) {
    replacements.submittedDateFrom = submittedDateFrom;
    where.push(`(${SUBMITTED_AT_SQL})::date >= :submittedDateFrom::date`);
  }
  if (submittedDateTo) {
    replacements.submittedDateTo = submittedDateTo;
    where.push(`(${SUBMITTED_AT_SQL})::date <= :submittedDateTo::date`);
  }
  if (searchPattern) {
    replacements.searchPattern = searchPattern;
    where.push(`(
      st."name" ILIKE :searchPattern ESCAPE '\\'
      OR cg."name" ILIKE :searchPattern ESCAPE '\\'
      OR p."projectName" ILIKE :searchPattern ESCAPE '\\'
      OR p."projectUniqueId" ILIKE :searchPattern ESCAPE '\\'
      OR EXISTS (
        SELECT 1 FROM "projectUnitDetails" pud
        WHERE pud."projectId" = p."Id"
          AND (pud."isDeleted" = 0 OR pud."isDeleted" IS NULL)
          AND pud."titleOrProjectName" ILIKE :searchPattern ESCAPE '\\'
      )
    )`);
  }

  const cte = `
    WITH filtered AS (
      SELECT
        p."Id",
        p."stateId",
        p."districtId",
        p."sectorId",
        p."cgoId",
        p."refStatusId",
        ${cgoProposalSql("p")} AS "isCgo",
        COALESCE(fd."totalProjectCost", 0)::float8 AS "amountLakhs"
      FROM "projects" p
      LEFT JOIN "projectFinancialDetails" fd ON fd."projectId" = p."Id"
      LEFT JOIN "states" st ON st."Id" = p."stateId"
      LEFT JOIN "cgos" cg ON cg."Id" = p."cgoId"
      WHERE ${where.join("\n        AND ")}
    ),
    scoped AS (
      SELECT
        f.*,
        CASE WHEN f."isCgo" THEN 'CGO' ELSE 'STATE' END AS "rowType",
        CASE WHEN f."isCgo" THEN f."cgoId" ELSE f."stateId" END AS "entityId"
      FROM filtered f
    )
  `;

  return { cte, replacements };
};

const emptyMinistrySummary = (metas, page, limit) => ({
  viewerLevel: LEVEL.MINISTRY,
  states: 0,
  cgos: 0,
  projects: 0,
  statuses: emptyStatusCells(metas),
  rows: [],
  page,
  limit,
  total: 0,
  totalPages: 0,
  showingFrom: 0,
  showingTo: 0,
});

/**
 * State / CGO proposal summary for the ministry screen.
 * Cards are the headline counts. Each row is one state or one CGO across
 * every financial year, unless yearId narrows the set. Coverage counts and
 * per-status count plus cost sit on that row.
 * totalProjectCost is stored in ₹ lakh; amountCrore is that figure / 100.
 */
const getMinistryStateCgoSummary = async ({
  actorId,
  search = "",
  page = 1,
  limit = 10,
  sectorId = null,
  yearId = null,
  submittedDateFrom = null,
  submittedDateTo = null,
}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

  const user = await db.users.findByPk(actorId, { attributes: ["Id"] });
  if (!user) {
    throw new Error("User not found");
  }

  const [actor, master] = await Promise.all([resolveActor(actorId), loadStatusMaster()]);
  if (actor.level !== LEVEL.MINISTRY) {
    throw forbidden("This summary is available to the Ministry only.");
  }

  const fromDate = parseIsoDate(submittedDateFrom, "submittedDateFrom");
  const toDate = parseIsoDate(submittedDateTo, "submittedDateTo");
  if (fromDate && toDate && fromDate > toDate) {
    throw badRequest("submittedDateFrom cannot be after submittedDateTo.");
  }

  const metas = statusMeta(master);
  const statusIds = metas.map((meta) => meta.statusId).filter(Boolean);
  if (statusIds.length === 0) {
    return emptyMinistrySummary(metas, pageNum, limitNum);
  }

  const { cte, replacements } = buildMinistrySummaryScope(
    {
      sectorIds: parseIdList(sectorId),
      yearIds: parseIdList(yearId),
      submittedDateFrom: fromDate,
      submittedDateTo: toDate,
      searchPattern: likePattern(search),
    },
    metas
  );

  const cardsSql = `
    ${cte}
    SELECT
      COUNT(*)::int AS projects,
      COUNT(DISTINCT "entityId") FILTER (WHERE "rowType" = 'STATE' AND "entityId" IS NOT NULL)::int AS states,
      COUNT(DISTINCT "entityId") FILTER (WHERE "rowType" = 'CGO' AND "entityId" IS NOT NULL)::int AS cgos,
      ${statusAggregateSql("scoped")}
    FROM scoped
  `;

  const totalSql = `
    ${cte}
    SELECT COUNT(*)::int AS total
    FROM (
      SELECT 1
      FROM scoped
      GROUP BY "rowType", "entityId"
    ) groups
  `;

  const rowsSql = `
    ${cte},
    district_counts AS (
      SELECT "rowType", "entityId", COUNT(DISTINCT "districtId")::int AS districts
      FROM (
        SELECT s."rowType", s."entityId", s."districtId"
        FROM scoped s
        WHERE s."districtId" IS NOT NULL
        UNION
        SELECT s."rowType", s."entityId", pud."districtId"
        FROM scoped s
        JOIN "projectUnitDetails" pud ON pud."projectId" = s."Id"
        WHERE pud."districtId" IS NOT NULL
          AND (pud."isDeleted" = 0 OR pud."isDeleted" IS NULL)
      ) districts
      GROUP BY 1, 2
    )
    SELECT
      s."rowType",
      s."entityId",
      COUNT(*)::int AS projects,
      COUNT(DISTINCT s."sectorId") FILTER (WHERE s."sectorId" IS NOT NULL)::int AS sectors,
      COALESCE(MAX(dc.districts), 0)::int AS districts,
      MAX(CASE WHEN s."rowType" = 'CGO' THEN cg."name" ELSE st."name" END) AS name,
      ${statusAggregateSql("s")}
    FROM scoped s
    LEFT JOIN district_counts dc
      ON dc."rowType" = s."rowType"
     AND dc."entityId" IS NOT DISTINCT FROM s."entityId"
    LEFT JOIN "states" st ON s."rowType" = 'STATE' AND st."Id" = s."entityId"
    LEFT JOIN "cgos" cg ON s."rowType" = 'CGO' AND cg."Id" = s."entityId"
    GROUP BY s."rowType", s."entityId"
    ORDER BY projects DESC, name ASC NULLS LAST
    LIMIT :limit OFFSET :offset
  `;

  const pageReplacements = {
    ...replacements,
    limit: limitNum,
    offset: (pageNum - 1) * limitNum,
  };

  const [cardRows, totalRows, rowRows] = await Promise.all([
    db.sequelize.query(cardsSql, { replacements, type: db.Sequelize.QueryTypes.SELECT }),
    db.sequelize.query(totalSql, { replacements, type: db.Sequelize.QueryTypes.SELECT }),
    db.sequelize.query(rowsSql, { replacements: pageReplacements, type: db.Sequelize.QueryTypes.SELECT }),
  ]);

  const cards = cardRows[0] || {};
  const total = Number(totalRows[0]?.total) || 0;
  const showingFrom = total === 0 ? 0 : pageReplacements.offset + 1;
  const showingTo = Math.min(pageReplacements.offset + rowRows.length, total);

  return {
    viewerLevel: LEVEL.MINISTRY,
    states: Number(cards.states) || 0,
    cgos: Number(cards.cgos) || 0,
    projects: Number(cards.projects) || 0,
    statuses: statusCells(cards, metas),
    rows: rowRows.map((row) => ({
      type: row.rowType,
      id: row.entityId || null,
      name: row.name || null,
      projects: Number(row.projects) || 0,
      districts: Number(row.districts) || 0,
      sectors: Number(row.sectors) || 0,
      statuses: statusCells(row, metas),
    })),
    page: pageNum,
    limit: limitNum,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / limitNum),
    showingFrom,
    showingTo,
  };
};

module.exports = {
  listProposals,
  getProposalStatuses,
  getMinistryStateCgoSummary,
};
