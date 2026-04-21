"use strict";
const fs = require("fs");
const path = require("path");
const { Sequelize } = require("sequelize");

const basename = path.basename(__filename);
const db = {};
const env = process.env.NODE_ENV || "development";
const baseConfig = require(path.join(__dirname, "..", "config", "config.js"))[env];

// clone config and override with DB2 vars for pmjvk1
const config = {
  ...baseConfig,
  username: process.env.DB2USERNAME || baseConfig.username,
  password: process.env.DB2PASSWORD || baseConfig.password,
  database: "pmjvk1",
  host: process.env.DB2HOST || baseConfig.host,
  port: process.env.DB2PORT || baseConfig.port,
  dialect: process.env.DB2DIALECT || baseConfig.dialect,
};

const sequelize = new Sequelize(
  config.database,
  config.username,
  config.password,
  config
);

const modelsDir = path.join(__dirname, "..", "models");

fs.readdirSync(modelsDir)
  .filter((file) => {
    return (
      file.indexOf(".") !== 0 &&
      file.slice(-3) === ".js" &&
      file !== "index.js" &&
      file !== "index2.js"
    );
  })
  .forEach((file) => {
    const modelFactory = require(path.join(modelsDir, file));
    if (typeof modelFactory !== "function") return;
    const model = modelFactory(sequelize, Sequelize.DataTypes);
    db[model.name] = model;
  });

Object.keys(db).forEach((modelName) => {
  if (db[modelName].associate) db[modelName].associate(db);
});

db.sequelize = sequelize;
db.Sequelize = Sequelize;

module.exports = db;