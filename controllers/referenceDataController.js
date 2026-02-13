const db = require("../models");
const { resServerError, resFound } = require("../utils/response");

/**
 * Get dropdown data for multiple reference tables using Sequelize
 * Executes all queries in parallel using Promise.all
 */
const getProjectsFormDropdowns = async (req, res) => {
  try {
    // Array of model names to fetch
    const modelNames = [
      "states",
      "districts",
      "sectors",
      "subSectors",
      "projectTypes",
      "projectSubTypes",
      "projectSchemes",
      "areaTypes",
      "blocks",
      "projectTenures",
      "financialYears",
      "landAreaUnits",
      "organisationTypes",
      "promoterTypes",
      "implementingLineMinistries",
      "tenderTypes",
      "tenderStatuses",
      "projectStatuses",
      "projectStages",
      "modesOfImplementation",
    ];

    // Create Sequelize findAll promises for all models
    const queries = modelNames.map(async (modelName) => {
      const model = db[modelName];
      if (!model) {
        return { modelName, data: [] };
      }
      const data = await model.findAll({
        order: [["createdAt", "DESC"]],
      });
      return { modelName, data };
    });

    // Execute all queries in parallel
    const results = await Promise.all(queries);

    // Build response object with model names as keys
    const response = {};
    results.forEach(({ modelName, data }) => {
      response[modelName] = data;
    });

    return resFound(res, response);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  getProjectsFormDropdowns,
};
