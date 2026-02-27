"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    const tableExists = async (table) => {
      try {
        await queryInterface.describeTable(table, { transaction });
        return true;
      } catch (error) {
        return false;
      }
    };

    const columnExists = async (table, column) => {
      if (!(await tableExists(table))) {
        return false;
      }
      const tableDef = await queryInterface.describeTable(table, { transaction });
      return !!tableDef[column];
    };

    const addIfNotExists = async (table, column, definition) => {
      if (!(await columnExists(table, column))) {
        await queryInterface.addColumn(table, column, definition, { transaction });
      }
    };

    const recreateTable = async (table, attributes) => {
      if (await tableExists(table)) {
        await queryInterface.dropTable(table, { transaction });
      }
      await queryInterface.createTable(table, attributes, { transaction });
    };

    try {
      // Administrative Sanctions – add legacy-style fields
      await addIfNotExists("administrativeSanctions", "stateId", {
        type: Sequelize.STRING(15),
        allowNull: true,
        references: {
          model: "states",
          key: "Id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
      await addIfNotExists("administrativeSanctions", "releaseDate", {
        type: Sequelize.STRING(25),
        allowNull: true,
      });
      await addIfNotExists("administrativeSanctions", "sanctionNumber", {
        type: Sequelize.STRING(255),
        allowNull: true,
      });
      await addIfNotExists("administrativeSanctions", "ifdNumber", {
        type: Sequelize.STRING(255),
        allowNull: true,
      });
      await addIfNotExists("administrativeSanctions", "ifdDetails", {
        type: Sequelize.STRING(500),
        allowNull: true,
      });
      await addIfNotExists("administrativeSanctions", "relType", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
      await addIfNotExists("administrativeSanctions", "installment", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
      await addIfNotExists("administrativeSanctions", "allocatedAmount", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("administrativeSanctions", "remarks", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
      await addIfNotExists("administrativeSanctions", "year", {
        type: Sequelize.STRING(25),
        allowNull: true,
      });
      await addIfNotExists("administrativeSanctions", "statusRelease", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });

      // Blocks – add demographic / code fields
      await addIfNotExists("blocks", "blockCode", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
      await addIfNotExists("blocks", "abpCode", {
        type: Sequelize.STRING(10),
        allowNull: true,
      });
      await addIfNotExists("blocks", "totalMinorityPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("blocks", "totalMinorityPercentage", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("blocks", "muslimsPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("blocks", "christiansPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("blocks", "sikhsPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("blocks", "buddhistsPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("blocks", "jainsPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("blocks", "type", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });

      // Districts – add demographic / code fields
      await addIfNotExists("districts", "distCode", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
      await addIfNotExists("districts", "distCodeOld", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
      await addIfNotExists("districts", "totalMinorityPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("districts", "totalMinorityPercentage", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("districts", "muslimsPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("districts", "christiansPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("districts", "sikhsPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("districts", "buddhistsPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("districts", "jainsPopulation", {
        type: Sequelize.FLOAT,
        allowNull: true,
      });
      await addIfNotExists("districts", "type", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });

      // lineMinisteries – add remarks/workflow fields
      await addIfNotExists("lineMinisteries", "remarks", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
      await addIfNotExists("lineMinisteries", "forwardedTo", {
        type: Sequelize.BIGINT,
        allowNull: true,
      });
      await addIfNotExists("lineMinisteries", "status", {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
      await addIfNotExists("lineMinisteries", "commentId", {
        type: Sequelize.BIGINT,
        allowNull: true,
      });
      await addIfNotExists("lineMinisteries", "omDate", {
        type: Sequelize.STRING(50),
        allowNull: true,
      });

      // Master tables – create if not present
      await recreateTable("autonomousDistrictCouncils", {
        Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
        stateId: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: { model: "states", key: "Id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        districtId: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: { model: "districts", key: "Id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        msdpLocalBodyTypeId: { type: Sequelize.INTEGER, allowNull: true },
        localBodyCode: { type: Sequelize.INTEGER, allowNull: true },
        localBodyName: { type: Sequelize.STRING(255), allowNull: true },
        createdBy: { type: Sequelize.INTEGER, allowNull: true },
        updatedBy: { type: Sequelize.INTEGER, allowNull: true },
        createdAt: { type: Sequelize.DATE, allowNull: true },
        updatedAt: { type: Sequelize.DATE, allowNull: true },
        isActive: { type: Sequelize.BOOLEAN, allowNull: true },
      });

      await recreateTable("municipalCorporations", {
        Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
        stateId: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: { model: "states", key: "Id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        districtId: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: { model: "districts", key: "Id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        msdpLocalBodyTypeId: { type: Sequelize.INTEGER, allowNull: true },
        localBodyCode: { type: Sequelize.INTEGER, allowNull: true },
        localBodyName: { type: Sequelize.STRING(255), allowNull: true },
        createdBy: { type: Sequelize.INTEGER, allowNull: true },
        updatedBy: { type: Sequelize.INTEGER, allowNull: true },
        createdAt: { type: Sequelize.DATE, allowNull: true },
        updatedAt: { type: Sequelize.DATE, allowNull: true },
        isActive: { type: Sequelize.BOOLEAN, allowNull: true },
      });

      await recreateTable("hq", {
        Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
        name: { type: Sequelize.STRING(255), allowNull: true },
        stateId: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: { model: "states", key: "Id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        districtId: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: { model: "districts", key: "Id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        createdBy: { type: Sequelize.INTEGER, allowNull: true },
        updatedBy: { type: Sequelize.INTEGER, allowNull: true },
        createdAt: { type: Sequelize.DATE, allowNull: true },
        updatedAt: { type: Sequelize.DATE, allowNull: true },
        type: { type: Sequelize.INTEGER, allowNull: true },
      });

      // Recreate towns table with desired structure
      await recreateTable("towns", {
        Id: { type: Sequelize.STRING(15), allowNull: false, primaryKey: true },
        stateId: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: { model: "states", key: "Id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        districtId: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: { model: "districts", key: "Id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        blockId: {
          type: Sequelize.STRING(15),
          allowNull: true,
          references: { model: "blocks", key: "Id" },
          onUpdate: "CASCADE",
          onDelete: "SET NULL",
        },
        name: { type: Sequelize.STRING(255), allowNull: true },
        code: { type: Sequelize.INTEGER, allowNull: true },
        msdpLocalBodyTypeId: { type: Sequelize.INTEGER, allowNull: true },
        localBodyCode: { type: Sequelize.INTEGER, allowNull: true },
        localBodyName: { type: Sequelize.STRING(255), allowNull: true },
        totalMinorityPopulation: { type: Sequelize.FLOAT, allowNull: true },
        totalMinorityPercentage: { type: Sequelize.FLOAT, allowNull: true },
        muslimsPopulation: { type: Sequelize.FLOAT, allowNull: true },
        christiansPopulation: { type: Sequelize.FLOAT, allowNull: true },
        sikhsPopulation: { type: Sequelize.FLOAT, allowNull: true },
        buddhistsPopulation: { type: Sequelize.FLOAT, allowNull: true },
        jainsPopulation: { type: Sequelize.FLOAT, allowNull: true },
        type: { type: Sequelize.INTEGER, allowNull: true },
        createdBy: { type: Sequelize.INTEGER, allowNull: true },
        updatedBy: { type: Sequelize.INTEGER, allowNull: true },
        createdAt: { type: Sequelize.DATE, allowNull: true },
        updatedAt: { type: Sequelize.DATE, allowNull: true },
        isActive: { type: Sequelize.BOOLEAN, allowNull: true },
      });

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();

    const columnExists = async (table, column) => {
      try {
        const tableDef = await queryInterface.describeTable(table, { transaction });
        return !!tableDef[column];
      } catch (error) {
        return false;
      }
    };

    const removeIfExists = async (table, column) => {
      if (await columnExists(table, column)) {
        await queryInterface.removeColumn(table, column, { transaction });
      }
    };

    const tableExists = async (table) => {
      try {
        await queryInterface.describeTable(table, { transaction });
        return true;
      } catch (error) {
        return false;
      }
    };

    const dropTableIfExists = async (table) => {
      if (await tableExists(table)) {
        await queryInterface.dropTable(table, { transaction });
      }
    };

    try {
      // Roll back lineMinisteries fields
      await removeIfExists("lineMinisteries", "omDate");
      await removeIfExists("lineMinisteries", "commentId");
      await removeIfExists("lineMinisteries", "status");
      await removeIfExists("lineMinisteries", "forwardedTo");
      await removeIfExists("lineMinisteries", "remarks");

      // Roll back districts fields
      await removeIfExists("districts", "type");
      await removeIfExists("districts", "jainsPopulation");
      await removeIfExists("districts", "buddhistsPopulation");
      await removeIfExists("districts", "sikhsPopulation");
      await removeIfExists("districts", "christiansPopulation");
      await removeIfExists("districts", "muslimsPopulation");
      await removeIfExists("districts", "totalMinorityPercentage");
      await removeIfExists("districts", "totalMinorityPopulation");
      await removeIfExists("districts", "distCodeOld");
      await removeIfExists("districts", "distCode");

      // Roll back blocks fields
      await removeIfExists("blocks", "type");
      await removeIfExists("blocks", "jainsPopulation");
      await removeIfExists("blocks", "buddhistsPopulation");
      await removeIfExists("blocks", "sikhsPopulation");
      await removeIfExists("blocks", "christiansPopulation");
      await removeIfExists("blocks", "muslimsPopulation");
      await removeIfExists("blocks", "totalMinorityPercentage");
      await removeIfExists("blocks", "totalMinorityPopulation");
      await removeIfExists("blocks", "abpCode");
      await removeIfExists("blocks", "blockCode");

      // Roll back administrativeSanctions fields
      await removeIfExists("administrativeSanctions", "statusRelease");
      await removeIfExists("administrativeSanctions", "year");
      await removeIfExists("administrativeSanctions", "remarks");
      await removeIfExists("administrativeSanctions", "allocatedAmount");
      await removeIfExists("administrativeSanctions", "installment");
      await removeIfExists("administrativeSanctions", "relType");
      await removeIfExists("administrativeSanctions", "ifdDetails");
      await removeIfExists("administrativeSanctions", "ifdNumber");
      await removeIfExists("administrativeSanctions", "sanctionNumber");
      await removeIfExists("administrativeSanctions", "releaseDate");
      await removeIfExists("administrativeSanctions", "stateId");

      // Drop master tables (and towns)
      await dropTableIfExists("towns");
      await dropTableIfExists("hq");
      await dropTableIfExists("municipalCorporations");
      await dropTableIfExists("autonomousDistrictCouncils");

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};

