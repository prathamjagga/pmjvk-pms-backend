"use strict";
const fs = require("fs");
const path = require("path");
const { Sequelize, DataTypes } = require("sequelize");
const basename = path.basename(__filename);
const db = {};
const env = process.env.NODE_ENV || "development";
const config = require(path.join(__dirname + "../../config/config.js"))[env];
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
sequelize
  .authenticate()
  .then(() => {
    console.log("PMJVK db connected..");
  })
  .catch((err) => {
    console.log(err);
  });
db.sequelize = sequelize;
db.Sequelize = Sequelize;


db.projects = require("./projects")(sequelize, DataTypes);
db.projectMilestones = require("./projectMilestones")(sequelize, DataTypes);
db.users = require("./users")(sequelize, DataTypes);
db.userProjects = require("./userProjects")(sequelize, DataTypes);
db.otps = require("./otps")(sequelize, DataTypes);
db.milestoneAttachments = require("./milestoneAttachments")(sequelize, DataTypes);
db.sectors = require("./sectors")(sequelize, DataTypes);
db.lineMinisteries = require("./lineMinisteries")(sequelize, DataTypes);
db.organizationTypes = require("./organizationTypes")(sequelize, DataTypes);
db.promoterTypes = require("./promoterTypes")(sequelize, DataTypes);
db.projectTypes = require("./projectTypes")(sequelize, DataTypes);
db.projectSchemes = require("./projectSchemes")(sequelize, DataTypes);
db.financialYears = require("./financialYears")(sequelize, DataTypes);
db.states = require("./states")(sequelize, DataTypes);
db.districts = require("./districts.js")(sequelize, DataTypes);
db.blocks = require("./blocks")(sequelize, DataTypes);
db.areaTypes = require("./areaTypes")(sequelize, DataTypes);
db.tenderStatuses = require("./tenderStatuses")(sequelize, DataTypes);
db.tenderTypes = require("./tenderTypes")(sequelize, DataTypes);


db.projects.hasMany(db.projectMilestones, {
  foreignKey: "projectId",
  as: "projectMilestones",
});
db.projects.hasMany(db.userProjects, {
  foreignKey: "projectId",
});
db.userProjects.belongsTo(db.projects, {
  foreignKey: "projectId",
});
db.users.hasMany(db.userProjects, {
  foreignKey: "userId",
});

db.userProjects.belongsTo(db.users, {
  foreignKey: "userId",
});

db.projectMilestones.hasMany(db.milestoneAttachments, {
  foreignKey: "milestoneId",
  as: "attachments",
});

module.exports = db;
