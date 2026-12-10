"use strict";

const QPR_PHYSICAL_STATUSES = Object.freeze([
  "Not Started",
  "WIP",
  "Completed",
  "Functional",
]);

const STATUS_RANK = new Map(
  QPR_PHYSICAL_STATUSES.map((status, index) => [status, index])
);

const getStatusTransitionError = (fromStatus, toStatus) => {
  if (!STATUS_RANK.has(toStatus)) {
    return `status must be one of: ${QPR_PHYSICAL_STATUSES.join(", ")}`;
  }

  if (
    !STATUS_RANK.has(fromStatus) ||
    STATUS_RANK.get(toStatus) <= STATUS_RANK.get(fromStatus)
  ) {
    return `Physical status can only move forward from ${fromStatus}`;
  }

  return null;
};

const isQprUnitUpdatable = (unit) =>
  Number(unit.droppedUnit || 0) <= 0 &&
  Number(unit.noOfUnitsTobedropped || 0) <= 0;

const getLegacyQprPhysicalStatus = (unit) => {
  if (Number(unit.noOfUnitsFunctional || 0) > 0) return "Functional";
  if (
    Number(unit.noOfUnitsCompleted || 0) > 0 ||
    Number(unit.noOfUnitsCompletedNotFunctional || 0) > 0
  ) {
    return "Completed";
  }
  if (Number(unit.noOfUnitsWorkInProgress || 0) > 0) return "WIP";
  return "Not Started";
};

const getQprUnitStatusCounters = (status) => ({
  noOfUnitsNotStarted: status === "Not Started" ? 1 : 0,
  noOfUnitsWorkInProgress: status === "WIP" ? 1 : 0,
  noOfUnitsCompleted: status === "Completed" ? 1 : 0,
  noOfUnitsCompletedNotFunctional: 0,
  noOfUnitsFunctional: status === "Functional" ? 1 : 0,
});

module.exports = {
  QPR_PHYSICAL_STATUSES,
  getStatusTransitionError,
  isQprUnitUpdatable,
  getLegacyQprPhysicalStatus,
  getQprUnitStatusCounters,
};
