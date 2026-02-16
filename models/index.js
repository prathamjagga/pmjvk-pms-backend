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


db.projects.hasMany(db.projectMilestones, {
  foreignKey: "projectId",
  as: "projectMilestones",
});
db.projects.hasMany(db.userProjects, {
  foreignKey: "projectId",
});
db.projects.belongsTo(db.sectors, {
  foreignKey: "sectorId",
  as: "sector"
});

db.sectors.hasMany(db.projects, {
  foreignKey: "sectorId",
  as: "projects"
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
      
db.projectMilestones.hasMany(db.milestoneAttachments,{
  foreignKey:"milestoneId",
  as:"attachments",
});

module.exports = db;
