"use strict";
const fs = require("fs");
const path = require("path");
const { Sequelize, DataTypes } = require("sequelize");
const basename = path.basename(__filename);
const db = {};
const env = process.env.NODE_ENV || "development";
const config = require(path.join(__dirname, "..", "config", "config.js"))[env];
let sequelize;
if (config.use_env_variable) {
  sequelize = new Sequelize(process.env[config.use_env_variable], config);
} else {
  sequelize = new Sequelize(
    config.database,
    config.username,
    config.password,
    config
  );
}
fs.readdirSync(__dirname)
  .filter((file) => {
    return (
      file.indexOf(".") !== 0 && file !== basename && file.slice(-3) === ".js"
    );
  })
  .forEach((file) => {
    const model = require(path.join(__dirname, file))(
      sequelize,
      Sequelize.DataTypes
    );
    db[model.name] = model;
  });

Object.keys(db).forEach((modelName) => {
  if (db[modelName].associate) {
    db[modelName].associate(db);
  }
});

const {
  registerDashboardCacheHooks,
  registerSequelizeMutationHook,
} = require("../utils/cacheInvalidation");
registerDashboardCacheHooks(db);
registerSequelizeMutationHook(sequelize);
sequelize.authenticate()
  .then(() => console.log('DB connected'))
  .catch(err => {
    console.error('DB connection failed:', err.message);
  });
// Global hook to normalize refStatuses queries (mapping uppercase 'APPROVED' -> 'Approved' etc.)
const normalizeRefStatusesQueries = (options) => {
  if (!options) return;

  const traverseWhere = (whereObj) => {
    if (!whereObj || typeof whereObj !== 'object') return;

    if (Array.isArray(whereObj)) {
      for (const item of whereObj) {
        traverseWhere(item);
      }
      return;
    }

    if (whereObj.name !== undefined) {
      if (typeof whereObj.name === 'string') {
        const val = whereObj.name.toUpperCase();
        if (val === 'APPROVED') whereObj.name = 'Approved';
        else if (val === 'DRAFT') whereObj.name = 'Draft';
        else if (val === 'CLOSED') whereObj.name = 'Closed';
        else if (val === 'SUBMITTED') whereObj.name = 'Submitted';
        else if (val === 'REJECTED') whereObj.name = 'Rejected';
      }
    }

    const keys = Object.getOwnPropertySymbols(whereObj).concat(Object.keys(whereObj));
    for (const key of keys) {
      if (key !== 'name' && whereObj[key] && typeof whereObj[key] === 'object') {
        traverseWhere(whereObj[key]);
      }
    }
  };

  if (options.model && options.model.name === 'refStatuses') {
    traverseWhere(options.where);
  }

  if (options.include && Array.isArray(options.include)) {
    for (const inc of options.include) {
      if (inc.model && inc.model.name === 'refStatuses') {
        traverseWhere(inc.where);
      }
      normalizeRefStatusesQueries(inc);
    }
  }
};

sequelize.addHook('beforeFind', (options) => {
  normalizeRefStatusesQueries(options);
});

db.sequelize = sequelize;
db.Sequelize = Sequelize;

module.exports = db;
