"use strict";

/**
 * Proposal workflow status vocabulary.
 *
 * A proposal carries exactly one status: `projects.refStatusId` -> `refStatuses`.
 * What a viewer sees is derived from that id through VIEW_MATRIX, so lower
 * levels get "At State" / "At Ministry" for stages they do not own while the
 * owning level sees the exact status.
 */

/** Canonical names as stored (uppercase) in refStatuses.name. */
const STATUS = {
  DRAFT: "DRAFT",
  SUBMITTED: "SUBMITTED",
  RECOMMENDED_FOR_SLC: "RECOMMENDED FOR SLC",
  NOT_RECOMMENDED_FOR_SLC: "NOT RECOMMENDED FOR SLC",
  RETURNED_BY_STATE: "RETURNED BY STATE",
  NOT_APPROVED_BY_SLC: "NOT APPROVED BY SLC",
  SUBMITTED_TO_MINISTRY: "SUBMITTED TO MINISTRY",
  SENT_TO_LINE_MINISTRY: "SENT TO LINE MINISTRY",
  RECOMMENDED_FOR_SC: "RECOMMENDED FOR SC",
  NOT_RECOMMENDED_FOR_SC: "NOT RECOMMENDED FOR SC",
  RECOMMENDED_BY_SC: "RECOMMENDED BY SC",
  NOT_RECOMMENDED_BY_SC: "NOT RECOMMENDED BY SC",
  RETURNED_BY_SC: "RETURNED BY SC",
  NOT_RECOMMENDED_BY_EC: "NOT RECOMMENDED BY EC",
  RETURNED_BY_EC: "RETURNED BY EC",
  APPROVED: "APPROVED",
};

/** Workflow order; drives dropdown ordering. */
const STATUS_ORDER = Object.values(STATUS);

/** Viewer levels. District / State / Ministry are the three principal levels. */
const LEVEL = {
  DISTRICT: "DISTRICT",
  IMPLEMENTING_AGENCY: "IMPLEMENTING_AGENCY",
  STATE: "STATE",
  CGO: "CGO",
  MINISTRY: "MINISTRY",
  LINE_MINISTRY: "LINE_MINISTRY",
};

/** Roles not listed here resolve to MINISTRY; the route's permission check gates access. */
const LEVEL_ROLE_NAMES = {
  [LEVEL.DISTRICT]: ["District Agency", "District Officer", "Field Officer"],
  [LEVEL.IMPLEMENTING_AGENCY]: ["Implementing Agency"],
  [LEVEL.STATE]: ["State Agency", "State Officer"],
  [LEVEL.CGO]: [
    "CGO( Central Government Organization)",
    "CGO State Officer",
    "CGO District Officer",
    "CGO Field Officer",
  ],
  [LEVEL.LINE_MINISTRY]: ["Line Ministry"],
};

/** CGO roles whose visibility narrows further to their own district / state. */
const CGO_DISTRICT_ROLE_NAMES = ["CGO District Officer", "CGO Field Officer"];
const CGO_STATE_ROLE_NAMES = ["CGO State Officer"];

/** Creator buckets for the `createdBy` filter and the Created By column. */
const CREATOR = {
  DISTRICT: "District",
  IMPLEMENTING_AGENCY: "Implementing Agency",
  STATE: "State",
  CGO: "CGO",
};

const CREATOR_ROLE_NAMES = {
  [CREATOR.DISTRICT]: LEVEL_ROLE_NAMES[LEVEL.DISTRICT],
  [CREATOR.IMPLEMENTING_AGENCY]: LEVEL_ROLE_NAMES[LEVEL.IMPLEMENTING_AGENCY],
  [CREATOR.STATE]: LEVEL_ROLE_NAMES[LEVEL.STATE],
  [CREATOR.CGO]: LEVEL_ROLE_NAMES[LEVEL.CGO],
};

const AT_STATE = "At State";
const AT_MINISTRY = "At Ministry";
const RETURNED_BY_MINISTRY = "Returned By Ministry";
const REJECTED_BY_MINISTRY = "Rejected By Ministry";

/**
 * Status label per viewer level. A status missing from a level's map is not
 * visible to that level at all.
 */
const MINISTRY_VIEW = {
  [STATUS.SUBMITTED_TO_MINISTRY]: "Submitted to Ministry",
  [STATUS.SENT_TO_LINE_MINISTRY]: "Sent to Line Ministry",
  [STATUS.RECOMMENDED_FOR_SC]: "Recommended for SC",
  [STATUS.NOT_RECOMMENDED_FOR_SC]: "Not Recommended for SC",
  [STATUS.RECOMMENDED_BY_SC]: "Recommended By SC",
  [STATUS.NOT_RECOMMENDED_BY_SC]: "Not Recommended By SC",
  [STATUS.RETURNED_BY_SC]: "Returned By SC",
  [STATUS.NOT_RECOMMENDED_BY_EC]: "Not Recommended By EC",
  [STATUS.RETURNED_BY_EC]: "Returned By EC",
  [STATUS.APPROVED]: "Approved",
};

const MINISTRY_IN_PROGRESS = [
  STATUS.SENT_TO_LINE_MINISTRY,
  STATUS.RECOMMENDED_FOR_SC,
  STATUS.NOT_RECOMMENDED_FOR_SC,
  STATUS.RECOMMENDED_BY_SC,
  STATUS.NOT_RECOMMENDED_BY_SC,
];

const asAtMinistry = (statuses) =>
  Object.fromEntries(statuses.map((status) => [status, AT_MINISTRY]));

const VIEW_MATRIX = {
  [LEVEL.MINISTRY]: MINISTRY_VIEW,

  [LEVEL.LINE_MINISTRY]: {
    [STATUS.SENT_TO_LINE_MINISTRY]: MINISTRY_VIEW[STATUS.SENT_TO_LINE_MINISTRY],
  },

  [LEVEL.STATE]: {
    [STATUS.DRAFT]: "Draft",
    [STATUS.SUBMITTED]: "Submitted",
    [STATUS.RECOMMENDED_FOR_SLC]: "Recommended for SLC",
    [STATUS.NOT_RECOMMENDED_FOR_SLC]: "Not Recommended for SLC",
    [STATUS.RETURNED_BY_STATE]: "Returned By State",
    [STATUS.NOT_APPROVED_BY_SLC]: "Not Approved By SLC",
    [STATUS.SUBMITTED_TO_MINISTRY]: "Approved By SLC",
    ...asAtMinistry(MINISTRY_IN_PROGRESS),
    [STATUS.RETURNED_BY_SC]: RETURNED_BY_MINISTRY,
    [STATUS.NOT_RECOMMENDED_BY_EC]: REJECTED_BY_MINISTRY,
    [STATUS.RETURNED_BY_EC]: RETURNED_BY_MINISTRY,
    [STATUS.APPROVED]: "Approved",
  },

  [LEVEL.CGO]: {
    [STATUS.DRAFT]: "Draft",
    [STATUS.SUBMITTED_TO_MINISTRY]: "Submitted to Ministry",
    ...asAtMinistry(MINISTRY_IN_PROGRESS),
    [STATUS.RETURNED_BY_SC]: RETURNED_BY_MINISTRY,
    [STATUS.NOT_RECOMMENDED_BY_EC]: REJECTED_BY_MINISTRY,
    [STATUS.RETURNED_BY_EC]: RETURNED_BY_MINISTRY,
    [STATUS.APPROVED]: "Approved",
  },

  [LEVEL.DISTRICT]: {
    [STATUS.DRAFT]: "Draft",
    [STATUS.SUBMITTED]: "Submitted",
    [STATUS.RECOMMENDED_FOR_SLC]: AT_STATE,
    [STATUS.NOT_RECOMMENDED_FOR_SLC]: AT_STATE,
    [STATUS.RETURNED_BY_STATE]: "Returned By State",
    [STATUS.NOT_APPROVED_BY_SLC]: "Rejected By State",
    [STATUS.SUBMITTED_TO_MINISTRY]: AT_MINISTRY,
    ...asAtMinistry(MINISTRY_IN_PROGRESS),
    // Ministry returns land with the state, which may return them onward.
    [STATUS.RETURNED_BY_SC]: AT_STATE,
    [STATUS.NOT_RECOMMENDED_BY_EC]: REJECTED_BY_MINISTRY,
    [STATUS.RETURNED_BY_EC]: AT_STATE,
    [STATUS.APPROVED]: "Approved",
  },
};
VIEW_MATRIX[LEVEL.IMPLEMENTING_AGENCY] = VIEW_MATRIX[LEVEL.DISTRICT];

/**
 * Allowed status transitions per acting level. Feeds `allowedActions` on the
 * list today and will guard the write APIs.
 */
const CREATOR_LEVELS = [LEVEL.DISTRICT, LEVEL.IMPLEMENTING_AGENCY];

const TRANSITIONS = [
  { action: "CREATE", from: null, to: STATUS.DRAFT, levels: [...CREATOR_LEVELS, LEVEL.STATE, LEVEL.CGO] },
  { action: "SUBMIT", from: STATUS.DRAFT, to: STATUS.SUBMITTED, levels: CREATOR_LEVELS },
  { action: "RESUBMIT", from: STATUS.RETURNED_BY_STATE, to: STATUS.SUBMITTED, levels: CREATOR_LEVELS },

  // State-created proposals are saved straight into the SLC-eligible pool.
  { action: "SAVE_FOR_SLC", from: STATUS.DRAFT, to: STATUS.RECOMMENDED_FOR_SLC, levels: [LEVEL.STATE] },
  { action: "RECOMMEND_FOR_SLC", from: STATUS.SUBMITTED, to: STATUS.RECOMMENDED_FOR_SLC, levels: [LEVEL.STATE] },
  { action: "NOT_RECOMMEND_FOR_SLC", from: STATUS.SUBMITTED, to: STATUS.NOT_RECOMMENDED_FOR_SLC, levels: [LEVEL.STATE] },
  { action: "RETURN_TO_CREATOR", from: STATUS.NOT_RECOMMENDED_FOR_SLC, to: STATUS.RETURNED_BY_STATE, levels: [LEVEL.STATE] },
  { action: "RETURN_TO_CREATOR", from: STATUS.RETURNED_BY_SC, to: STATUS.RETURNED_BY_STATE, levels: [LEVEL.STATE] },
  { action: "RETURN_TO_CREATOR", from: STATUS.RETURNED_BY_EC, to: STATUS.RETURNED_BY_STATE, levels: [LEVEL.STATE] },
  { action: "RESUBMIT_TO_SLC", from: STATUS.RETURNED_BY_SC, to: STATUS.RECOMMENDED_FOR_SLC, levels: [LEVEL.STATE] },
  { action: "RESUBMIT_TO_SLC", from: STATUS.RETURNED_BY_EC, to: STATUS.RECOMMENDED_FOR_SLC, levels: [LEVEL.STATE] },
  { action: "SLC_REJECT", from: STATUS.RECOMMENDED_FOR_SLC, to: STATUS.NOT_APPROVED_BY_SLC, levels: [LEVEL.STATE] },
  { action: "SUBMIT_TO_MINISTRY", from: STATUS.RECOMMENDED_FOR_SLC, to: STATUS.SUBMITTED_TO_MINISTRY, levels: [LEVEL.STATE] },

  // CGO skips the SLC entirely.
  { action: "SUBMIT_TO_MINISTRY", from: STATUS.DRAFT, to: STATUS.SUBMITTED_TO_MINISTRY, levels: [LEVEL.CGO] },
  { action: "RESUBMIT_TO_MINISTRY", from: STATUS.RETURNED_BY_SC, to: STATUS.SUBMITTED_TO_MINISTRY, levels: [LEVEL.CGO] },
  { action: "RESUBMIT_TO_MINISTRY", from: STATUS.RETURNED_BY_EC, to: STATUS.SUBMITTED_TO_MINISTRY, levels: [LEVEL.CGO] },

  { action: "SEND_TO_LINE_MINISTRY", from: STATUS.SUBMITTED_TO_MINISTRY, to: STATUS.SENT_TO_LINE_MINISTRY, levels: [LEVEL.MINISTRY] },
  // Line Ministry returns a review only. The status stays Sent to Line Ministry.
  { action: "LINE_MINISTRY_RETURN", from: STATUS.SENT_TO_LINE_MINISTRY, to: STATUS.SENT_TO_LINE_MINISTRY, levels: [LEVEL.LINE_MINISTRY] },
  { action: "RECOMMEND_FOR_SC", from: STATUS.SENT_TO_LINE_MINISTRY, to: STATUS.RECOMMENDED_FOR_SC, levels: [LEVEL.MINISTRY] },
  { action: "NOT_RECOMMEND_FOR_SC", from: STATUS.SENT_TO_LINE_MINISTRY, to: STATUS.NOT_RECOMMENDED_FOR_SC, levels: [LEVEL.MINISTRY] },
  { action: "RETURN_TO_STATE_OR_CGO", from: STATUS.NOT_RECOMMENDED_FOR_SC, to: STATUS.RETURNED_BY_SC, levels: [LEVEL.MINISTRY] },

  { action: "SC_RECOMMEND", from: STATUS.RECOMMENDED_FOR_SC, to: STATUS.RECOMMENDED_BY_SC, levels: [LEVEL.MINISTRY] },
  { action: "SC_NOT_RECOMMEND", from: STATUS.RECOMMENDED_FOR_SC, to: STATUS.NOT_RECOMMENDED_BY_SC, levels: [LEVEL.MINISTRY] },
  { action: "SC_RETURN", from: STATUS.NOT_RECOMMENDED_BY_SC, to: STATUS.RETURNED_BY_SC, levels: [LEVEL.MINISTRY] },

  { action: "EC_APPROVE", from: STATUS.RECOMMENDED_BY_SC, to: STATUS.APPROVED, levels: [LEVEL.MINISTRY] },
  { action: "EC_REJECT", from: STATUS.RECOMMENDED_BY_SC, to: STATUS.NOT_RECOMMENDED_BY_EC, levels: [LEVEL.MINISTRY] },
  { action: "EC_RETURN", from: STATUS.RECOMMENDED_BY_SC, to: STATUS.RETURNED_BY_EC, levels: [LEVEL.MINISTRY] },
];

/** Uppercases and collapses spacing so "Pending/ Returned By SC" style names compare equal. */
const normalizeStatusName = (name) =>
  String(name || "")
    .trim()
    .toUpperCase()
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+/g, " ");

const getVisibleStatuses = (level) => Object.keys(VIEW_MATRIX[level] || {});

/** Role-specific label for a status, or null when the level cannot see it. */
const getStatusLabelForLevel = (level, statusName) =>
  VIEW_MATRIX[level]?.[normalizeStatusName(statusName)] || null;

const getAllowedTransitions = (statusName, level) => {
  const normalized = normalizeStatusName(statusName);
  return TRANSITIONS.filter(
    (transition) =>
      transition.from !== null &&
      transition.from === normalized &&
      (!level || transition.levels.includes(level))
  );
};

const isTransitionAllowed = (fromStatusName, toStatusName, level) =>
  getAllowedTransitions(fromStatusName, level).some(
    (transition) => transition.to === normalizeStatusName(toStatusName)
  );

module.exports = {
  STATUS,
  STATUS_ORDER,
  LEVEL,
  LEVEL_ROLE_NAMES,
  CGO_DISTRICT_ROLE_NAMES,
  CGO_STATE_ROLE_NAMES,
  CREATOR,
  CREATOR_ROLE_NAMES,
  VIEW_MATRIX,
  TRANSITIONS,
  normalizeStatusName,
  getVisibleStatuses,
  getStatusLabelForLevel,
  getAllowedTransitions,
  isTransitionAllowed,
};
