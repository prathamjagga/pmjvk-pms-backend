"use strict";
const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");
module.exports = (sequelize, DataTypes) => {
  class vouchers extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      // define association here
    }
  }
  vouchers.init(
    {
      Id: {
        type: DataTypes.STRING(15),
        allowNull: false,
        defaultValue: () => {
          const randomId = utils.genrateUUI();
          return randomId;
        },
        primaryKey: true,
      },
      voucherNumber: DataTypes.STRING(15),
      projectId: DataTypes.STRING(15),
      status:DataTypes.STRING(25),
      createdBy:DataTypes.STRING(15),
      updatedBy:DataTypes.STRING(15),
    },
    {
      sequelize,
      modelName: "vouchers",
      tableName: "vouchers",
    }
  );
  return vouchers;
};
