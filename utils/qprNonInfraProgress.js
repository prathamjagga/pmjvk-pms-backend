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

const toCumulativeProgress = (progress) => ({
  notStarted: progress.notStarted,
  workStarted: progress.workStarted + progress.completed + progress.functional,
  completed: progress.completed + progress.functional,
  functional: progress.functional,
});

const toDashboardProgressCounts = (progress) => ({
  unitsCompleted: progress.completed,
  functionalUnits: progress.functional,
  wipUnits: progress.workStarted - progress.completed,
  notStartedUnits: progress.notStarted,
});

const getProgressUpdateError = (previous, next, totalUnits) => {
  const fields = ["notStarted", "workStarted", "completed", "functional"];
  for (const field of fields) {
    if (!Number.isInteger(next[field]) || next[field] < 0) {
      return `${field} must be a non-negative integer`;
    }
  }

  const submittedTotal = fields.reduce((total, field) => total + next[field], 0);
  if (submittedTotal !== totalUnits) {
    return `All status counts must add up to the updateable unit count (${totalUnits}); received ${submittedTotal}`;
  }

  const nextCumulative = toCumulativeProgress(next);
  if (nextCumulative.completed > nextCumulative.workStarted) {
    return "completed cannot exceed workStarted";
  }
  if (nextCumulative.functional > nextCumulative.completed) {
    return "functional cannot exceed completed";
  }

  if (nextCumulative.notStarted > previous.notStarted) {
    return "notStarted units cannot increase";
  }
  if (nextCumulative.workStarted < previous.workStarted) {
    return "workStarted units cannot decrease";
  }
  if (nextCumulative.completed < previous.completed) {
    return "completed units cannot decrease";
  }
  if (nextCumulative.functional < previous.functional) {
    return "functional units cannot decrease";
  }
  if (fields.every((field) => nextCumulative[field] === previous[field])) {
    return "At least one progress count must move forward";
  }

  return null;
};

module.exports = {
  getCumulativeProgress,
  toCumulativeProgress,
  toDashboardProgressCounts,
  getProgressUpdateError,
};
