"use strict";

const getCumulativeProgress = (statusCounts) => {
  const wip = Number(statusCounts.WIP || 0);
  const completed = Number(statusCounts.Completed || 0);
  const functional = Number(statusCounts.Functional || 0);

  return {
    notStarted: Number(statusCounts["Not Started"] || 0),
    workStarted: wip + completed + functional,
    completed: completed + functional,
    functional,
  };
};

const getProgressUpdateError = (previous, next, totalUnits) => {
  const fields = ["notStarted", "workStarted", "completed", "functional"];
  for (const field of fields) {
    if (!Number.isInteger(next[field]) || next[field] < 0) {
      return `${field} must be a non-negative integer`;
    }
  }

  if (next.notStarted + next.workStarted !== totalUnits) {
    return `notStarted + workStarted must equal the updateable unit count (${totalUnits}); received ${next.notStarted + next.workStarted}`;
  }
  if (next.completed > next.workStarted) {
    return "completed cannot exceed workStarted";
  }
  if (next.functional > next.completed) {
    return "functional cannot exceed completed";
  }

  if (next.notStarted > previous.notStarted) {
    return "notStarted units cannot increase";
  }
  if (next.workStarted < previous.workStarted) {
    return "workStarted units cannot decrease";
  }
  if (next.completed < previous.completed) {
    return "completed units cannot decrease";
  }
  if (next.functional < previous.functional) {
    return "functional units cannot decrease";
  }
  if (fields.every((field) => next[field] === previous[field])) {
    return "At least one progress count must move forward";
  }

  return null;
};

module.exports = {
  getCumulativeProgress,
  getProgressUpdateError,
};
