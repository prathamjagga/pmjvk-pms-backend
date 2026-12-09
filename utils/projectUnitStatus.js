"use strict";

const getProjectUnitCounterStatus = (unit) => {
  if (Number(unit.droppedUnit || 0) > 0) return "Dropped";
  if (Number(unit.noOfUnitsFunctional || 0) > 0) return "Functional";
  if (
    Number(unit.noOfUnitsCompleted || 0) > 0 ||
    Number(unit.noOfUnitsCompletedNotFunctional || 0) > 0
  ) {
    return "Completed";
  }
  if (Number(unit.noOfUnitsWorkInProgress || 0) > 0) return "WIP";
  if (Number(unit.noOfUnitsNotStarted || 0) > 0) return "Not Started";
  return null;
};

module.exports = { getProjectUnitCounterStatus };
