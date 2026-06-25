"use strict";
const { Model } = require("sequelize");

const STATUS_CODE_TO_NAME = {
    APPROVED: "Approved",
    DRAFT: "Draft",
    CLOSED: "Closed",
    SUBMITTED: "Submitted",
    REJECTED: "Rejected",
};

const normalizeRefStatusWhere = (whereObj) => {
    if (!whereObj || typeof whereObj !== "object") return;

    if (Array.isArray(whereObj)) {
        for (const item of whereObj) {
            normalizeRefStatusWhere(item);
        }
        return;
    }

    if (whereObj.name !== undefined && typeof whereObj.name === "string") {
        const val = whereObj.name.toUpperCase();
        if (STATUS_CODE_TO_NAME[val]) {
            whereObj.name = STATUS_CODE_TO_NAME[val];
        }
    }

    const keys = Object.getOwnPropertySymbols(whereObj).concat(Object.keys(whereObj));
    for (const key of keys) {
        if (key !== "name" && whereObj[key] && typeof whereObj[key] === "object") {
            normalizeRefStatusWhere(whereObj[key]);
        }
    }
};

module.exports = (sequelize, DataTypes) => {
    class refStatuses extends Model {
        static associate(models) {
            refStatuses.hasMany(models.projects, { foreignKey: "refStatusId", as: "refStatuses" });
        }
    }

    refStatuses.init(
        {
            Id: {
                type: DataTypes.INTEGER,
                allowNull: false,
                primaryKey: true,
                field: "id",
            },

            name: {
                type: DataTypes.STRING(50),
                allowNull: false,
                field: "status_name",
            },

            label: {
                type: DataTypes.STRING(50),
                field: "status_name",
            },

            legacyId: {
                type: DataTypes.INTEGER,
                allowNull: false,
                field: "id",
            },
        },
        {
            sequelize,
            modelName: "refStatuses",
            tableName: "refStatuses",
            timestamps: false,
        }
    );

    refStatuses.addHook("beforeFind", (options) => {
        normalizeRefStatusWhere(options.where);
    });

    return refStatuses;
};
