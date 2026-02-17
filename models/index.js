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


<<<<<<< HEAD
db.projects = require("./projects")(sequelize, DataTypes);
db.projectMilestones = require("./projectMilestones")(sequelize, DataTypes);
db.projectLandDetails = require("./projectLandDetails")(sequelize, DataTypes);
db.projectContactDetails = require("./projectContactDetails")(sequelize, DataTypes);
db.projectTenderDetails = require("./projectTenderDetails")(sequelize, DataTypes);
db.projectFinancialDetails = require("./projectFinancialDetails")(sequelize, DataTypes);
db.projectFundingPartners = require("./projectFundingPartners")(sequelize, DataTypes);
db.users = require("./users")(sequelize, DataTypes);
db.userProjects = require("./userProjects")(sequelize, DataTypes);
db.otps = require("./otps")(sequelize, DataTypes);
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
db.landAreaUnits = require("./landAreaUnits")(sequelize, DataTypes);
db.vouchers = require("./vouchers")(sequelize, DataTypes);


db.projects.hasMany(db.projectMilestones, {
  foreignKey: "projectId",
  as: "projectMilestones",
});
db.projects.hasOne(db.projectLandDetails, {
  foreignKey: "projectId",
  as: "landDetails",
});
db.projectLandDetails.belongsTo(db.projects, {
  foreignKey: "projectId",
});
db.projects.hasOne(db.projectContactDetails, {
  foreignKey: "projectId",
  as: "contactDetails",
});
db.projectContactDetails.belongsTo(db.projects, {
  foreignKey: "projectId",
});
db.projectContactDetails.belongsTo(db.organizationTypes, {
  foreignKey: "organizationTypeId",
  as: "organizationType",
});
db.projectContactDetails.belongsTo(db.promoterTypes, {
  foreignKey: "promoterTypeId",
  as: "promoterType",
});
db.projectContactDetails.belongsTo(db.lineMinisteries, {
  foreignKey: "implementingLineMinistryId",
  as: "implementingLineMinistry",
});
db.projects.hasOne(db.projectTenderDetails, {
  foreignKey: "projectId",
  as: "tenderDetails",
});
db.projectTenderDetails.belongsTo(db.projects, {
  foreignKey: "projectId",
});
db.projectTenderDetails.belongsTo(db.tenderTypes, {
  foreignKey: "tenderTypeId",
  as: "tenderType",
});
db.projectTenderDetails.belongsTo(db.tenderStatuses, {
  foreignKey: "tenderStatusId",
  as: "tenderStatus",
});
db.projects.hasOne(db.projectFinancialDetails, {
  foreignKey: "projectId",
  as: "financialDetails",
});
db.projectFinancialDetails.belongsTo(db.projects, {
  foreignKey: "projectId",
});
db.projectFinancialDetails.belongsTo(db.financialYears, {
  foreignKey: "baseFinancialYearId",
  as: "baseFinancialYear",
});
db.projects.hasMany(db.projectFundingPartners, {
  foreignKey: "projectId",
  as: "fundingPartners",
});
db.projectFundingPartners.belongsTo(db.projects, {
  foreignKey: "projectId",
});
db.projectLandDetails.belongsTo(db.landAreaUnits, {
  foreignKey: "landAreaUnitId",
  as: "landAreaUnit",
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
// Master data hierarchy relationships
db.states.hasMany(db.districts, {
  foreignKey: "stateId",
  as: "districts",
});
db.districts.belongsTo(db.states, {
  foreignKey: "stateId",
  as: "state",
});
db.districts.hasMany(db.blocks, {
  foreignKey: "districtId",
  as: "blocks",
});
db.blocks.belongsTo(db.districts, {
  foreignKey: "districtId",
  as: "district",
});

// Project master-data relationships
db.projects.belongsTo(db.districts, {
  foreignKey: "districtId",
  as: "district",
});

db.projects.belongsTo(db.sectors, {
  foreignKey: "sectorId",
  as: "sector",
});

db.projects.belongsTo(db.projectTypes, {
  foreignKey: "projectTypeId",
  as: "projectType",
});

db.projects.belongsTo(db.projectSchemes, {
  foreignKey: "projectSchemeId",
  as: "projectScheme",
});

db.projects.belongsTo(db.areaTypes, {
  foreignKey: "areaTypeId",
  as: "areaType",
});

db.projects.belongsTo(db.blocks, {
  foreignKey: "blockId",
  as: "block",
});

db.projects.belongsTo(db.financialYears, {
  foreignKey: "projectTenureFromFYID",
  as: "projectTenureFrom",
});

db.projects.belongsTo(db.financialYears, {
  foreignKey: "projectTenureTillFY",
  as: "projectTenureTillFinancialYear",
});

=======
>>>>>>> 40e9ae6cec18d73742c4cfdc438966bb9f95a1a9
module.exports = db;
