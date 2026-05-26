const db = require("../models");

const getAllSectors = async () => {
  const result = await db.sectors.findAll({
    order: [["name", "ASC"]],
  });
  return result;
};

const getAllProjectSchemes = async () => {
  const result = await db.projectSchemes.findAll({
    order: [["name", "ASC"]],
  });
  return result;
};

const getAllProjectTypes = async (sectorId) => {
  const where = {};
  if (sectorId && String(sectorId).trim() !== "") {
    where.sectorId = String(sectorId).trim();
  }
  return await db.projectTypes.findAll({
    where,
    order: [["name", "ASC"]],
  });
};

const getAllProjectSubTypes = async (projectTypeId) => {
  return await db.projectSubTypes.findAll({
    where: { projectTypeId },
    order: [["name", "ASC"]],
  });
};

const getAllPromoterTypes = async () => {
  const result = await db.promoterTypes.findAll({
    order: [["name", "ASC"]],
  });
  return result;
};

const getAllTenderTypes = async () => {
  const result = await db.tenderTypes.findAll({
    order: [["name", "ASC"]],
  });
  return result;
};

const getAllTenderStatuses = async () => {
  const result = await db.tenderStatuses.findAll({
    order: [["name", "ASC"]],
  });
  return result;
};

const getAllAreaTypes = async () => {
  return await db.areaTypes.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllStates = async () => {
  return await db.states.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllDistricts = async () => {
  return await db.districts.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllBlocks = async () => {
  return await db.blocks.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllFinancialYears = async () => {
  return await db.financialYears.findAll({
    order: [["sortOrder", "ASC"]],
  });
};

const getAllOrganizationTypes = async () => {
  return await db.organizationTypes.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllLineMinisteries = async () => {
  return await db.lineMinisteries.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllLandAreaUnits = async () => {
  return await db.landAreaUnits.findAll({
    order: [["name", "ASC"]],
  });
};

const getAllRoles = async () => {
  return await db.roles.findAll({
    order: [["name", "ASC"]],
  });
};

module.exports = {
  getAllSectors,
  getAllProjectSchemes,
  getAllProjectTypes,
  getAllProjectSubTypes,
  getAllPromoterTypes,
  getAllTenderTypes,
  getAllTenderStatuses,
  getAllAreaTypes,
  getAllStates,
  getAllDistricts,
  getAllBlocks,
  getAllFinancialYears,
  getAllOrganizationTypes,
  getAllLineMinisteries,
  getAllLandAreaUnits,
  getAllRoles
};
