"use strict";

const getProjectPhysicalStatus = ({
  totalUnits,
  totalEffectiveUnits,
  totalFunctionalUnits,
  totalCompletedUnits,
  totalWipUnits,
  totalAttachedUnits = 0,
}) => {
  if (totalUnits > 0 && totalEffectiveUnits === 0) return "Dropped";
  if (totalEffectiveUnits > 0 && totalFunctionalUnits >= totalEffectiveUnits) {
    return "Functional";
  }
  if (totalEffectiveUnits > 0 && totalCompletedUnits >= totalEffectiveUnits) {
    return "Completed";
  }
  if (totalWipUnits > 0 || totalAttachedUnits > 0) return "Work In Progress";
  return "Not Started";
};

module.exports = { getProjectPhysicalStatus };
