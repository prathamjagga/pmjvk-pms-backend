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

const getAllProjectTypes = async () => {
  const result = await db.projectTypes.findAll({
    order: [["name", "ASC"]],
  });
  return result;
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

module.exports = {
  getAllSectors,
  getAllProjectSchemes,
  getAllProjectTypes,
  getAllPromoterTypes,
  getAllTenderTypes,
  getAllTenderStatuses,
};
