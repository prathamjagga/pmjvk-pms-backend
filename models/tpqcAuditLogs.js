"use strict";

const { Model } = require("sequelize");
const utils = require("../utils/generateUniqueId");

module.exports = (sequelize, DataTypes) => {
    class tpqcAuditLogs extends Model {
        static associate(models) {
            tpqcAuditLogs.belongsTo(models.users, {
                foreignKey: "userId",
                as: "user",
            });
        }
    }

    tpqcAuditLogs.init(
        {
            Id: {
                type: DataTypes.STRING(15),
                primaryKey: true,
                defaultValue: () => utils.genrateUUI(),
            },

            userId: DataTypes.STRING(15),

            action: {
                type: DataTypes.STRING(100),
                allowNull: false,
            },

            entityType: DataTypes.STRING(100),

            entityId: DataTypes.STRING(15),

            oldData: DataTypes.JSONB,

            newData: DataTypes.JSONB,

            ipAddress: DataTypes.STRING(100),
        },
        {
            sequelize,
            modelName: "tpqcAuditLogs",
            tableName: "tpqc_audit_logs",
            timestamps: true,
        }
    );

    return tpqcAuditLogs;
};