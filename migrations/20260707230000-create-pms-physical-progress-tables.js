"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const qi = queryInterface;

    // Helper to check if a table exists
    const tableExists = async (tableName) => {
      const tables = await qi.showAllTables();
      const normalized = tables.map((t) => {
        const name = typeof t === "string" ? t : t.tableName || t.name;
        return String(name).toLowerCase();
      });
      return normalized.includes(String(tableName).toLowerCase());
    };

    // Helper to generate 15-character unique IDs
    const generateUUID15 = () => {
      const alphabet = "1234567890abcdefghijklmnopqrstuvwxyz";
      let result = "";
      for (let i = 0; i < 15; i++) {
        result += alphabet[Math.floor(Math.random() * alphabet.length)];
      }
      return result;
    };

    // ─── 1. physical_progress_central_till_01052025 ───
    const centralTable = "physical_progress_central_till_01052025";
    if (!(await tableExists(centralTable))) {
      await qi.createTable(centralTable, {
        id: { type: Sequelize.STRING(15), primaryKey: true, allowNull: false },
        year_approval: { type: Sequelize.STRING(15), allowNull: true, references: { model: "financialYears", key: "Id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
        organization: { type: Sequelize.STRING(150), allowNull: true },
        units_number: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        centralshare: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        stateshare: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_cost: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_uc_received: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_central_release: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_state_release: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_expenditure: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_unspent_balance: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_uc_pending: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        completed_units: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        droped_unit: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        new_drop: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        new_drop_updated_at: { type: Sequelize.DATE, allowNull: true },
        new_drop_updated_by: { type: Sequelize.STRING(15), allowNull: true, references: { model: "users", key: "Id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
        wip_units: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        not_started_units: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        functional_units: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        not_functional_units: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_mount_urrendered: { type: Sequelize.DECIMAL(20, 4), allowNull: true }
      });
    } else {
      // Table exists, check if id column is VARCHAR or INT
      const cols = await qi.describeTable(centralTable);
      if (cols.id && cols.id.type.includes("INT")) {
        // Run UUID Migration ALTER pattern
        await qi.addColumn(centralTable, "legacyId", { type: Sequelize.INTEGER, allowNull: true });
        await qi.addColumn(centralTable, "id_uuid", { type: Sequelize.STRING(15), allowNull: true });
        
        // Populate legacyId and generate temporary UUIDs
        await qi.sequelize.query(`UPDATE "${centralTable}" SET "legacyId" = "id"`);
        const rows = await qi.sequelize.query(`SELECT "id" FROM "${centralTable}"`, { type: qi.sequelize.QueryTypes.SELECT });
        for (const row of rows) {
          const uuid = generateUUID15();
          await qi.sequelize.query(`UPDATE "${centralTable}" SET "id_uuid" = :uuid WHERE "id" = :id`, {
            replacements: { uuid, id: row.id }
          });
        }
        
        // Drop primary key constraint and replace id
        await qi.sequelize.query(`ALTER TABLE "${centralTable}" DROP CONSTRAINT IF EXISTS "${centralTable}_pkey" CASCADE`);
        await qi.removeColumn(centralTable, "id");
        await qi.renameColumn(centralTable, "id_uuid", "id");
        await qi.changeColumn(centralTable, "id", { type: Sequelize.STRING(15), allowNull: false, primaryKey: true });
        await qi.removeColumn(centralTable, "legacyId");
      }
      
      // Coerce FK columns
      if (cols.year_approval && !cols.year_approval.type.includes("VARCHAR(15)")) {
        await qi.changeColumn(centralTable, "year_approval", { type: Sequelize.STRING(15), allowNull: true });
      }
      if (cols.new_drop_updated_by && !cols.new_drop_updated_by.type.includes("VARCHAR(15)")) {
        await qi.changeColumn(centralTable, "new_drop_updated_by", { type: Sequelize.STRING(15), allowNull: true });
      }

      // Add constraints (ignore if already present)
      try {
        await qi.addConstraint(centralTable, {
          fields: ["year_approval"],
          type: "foreign key",
          name: "fk_pp_central_year_approval",
          references: { table: "financialYears", field: "Id" },
          onDelete: "SET NULL",
          onUpdate: "CASCADE"
        });
      } catch (err) {}

      try {
        await qi.addConstraint(centralTable, {
          fields: ["new_drop_updated_by"],
          type: "foreign key",
          name: "fk_pp_central_new_drop_user",
          references: { table: "users", field: "Id" },
          onDelete: "SET NULL",
          onUpdate: "CASCADE"
        });
      } catch (err) {}
    }

    // ─── 2. physical_progress_till_01052025 ───
    const stateTable = "physical_progress_till_01052025";
    if (!(await tableExists(stateTable))) {
      await qi.createTable(stateTable, {
        id: { type: Sequelize.STRING(15), primaryKey: true, allowNull: false },
        state_code: { type: Sequelize.STRING(15), allowNull: false, references: { model: "states", key: "Id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
        year_approval: { type: Sequelize.STRING(15), allowNull: true, references: { model: "financialYears", key: "Id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
        units_number: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        centralshare: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        stateshare: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_cost: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_central_release: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_state_release: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_expenditure: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_unspent_balance: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_uc_pending: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        completed_units: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        droped_unit: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        new_drop: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        new_drop_updated_at: { type: Sequelize.DATE, allowNull: true },
        new_drop_updated_by: { type: Sequelize.STRING(15), allowNull: true, references: { model: "users", key: "Id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
        wip_units: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        not_started_units: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        functional_units: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        not_functional_units: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_mount_urrendered: { type: Sequelize.DECIMAL(20, 4), allowNull: true }
      });
    } else {
      // Table exists, check if id column exists and its type
      const cols = await qi.describeTable(stateTable);
      if (!cols.id) {
        // Table exists but doesn't have ID column, add it as SERIAL first then VARCHAR
        await qi.sequelize.query(`ALTER TABLE "${stateTable}" ADD COLUMN "id" SERIAL PRIMARY KEY`);
        cols.id = { type: "INTEGER" };
      }
      
      if (cols.id && cols.id.type.includes("INT")) {
        // Run UUID Migration ALTER pattern
        await qi.addColumn(stateTable, "legacyId", { type: Sequelize.INTEGER, allowNull: true });
        await qi.addColumn(stateTable, "id_uuid", { type: Sequelize.STRING(15), allowNull: true });
        
        await qi.sequelize.query(`UPDATE "${stateTable}" SET "legacyId" = "id"`);
        const rows = await qi.sequelize.query(`SELECT "id" FROM "${stateTable}"`, { type: qi.sequelize.QueryTypes.SELECT });
        for (const row of rows) {
          const uuid = generateUUID15();
          await qi.sequelize.query(`UPDATE "${stateTable}" SET "id_uuid" = :uuid WHERE "id" = :id`, {
            replacements: { uuid, id: row.id }
          });
        }
        
        await qi.sequelize.query(`ALTER TABLE "${stateTable}" DROP CONSTRAINT IF EXISTS "${stateTable}_pkey" CASCADE`);
        await qi.removeColumn(stateTable, "id");
        await qi.renameColumn(stateTable, "id_uuid", "id");
        await qi.changeColumn(stateTable, "id", { type: Sequelize.STRING(15), allowNull: false, primaryKey: true });
        await qi.removeColumn(stateTable, "legacyId");
      }
      
      // Coerce FK columns
      if (cols.state_code && !cols.state_code.type.includes("VARCHAR(15)")) {
        await qi.changeColumn(stateTable, "state_code", { type: Sequelize.STRING(15), allowNull: false });
      }
      if (cols.year_approval && !cols.year_approval.type.includes("VARCHAR(15)")) {
        await qi.changeColumn(stateTable, "year_approval", { type: Sequelize.STRING(15), allowNull: true });
      }
      if (cols.new_drop_updated_by && !cols.new_drop_updated_by.type.includes("VARCHAR(15)")) {
        await qi.changeColumn(stateTable, "new_drop_updated_by", { type: Sequelize.STRING(15), allowNull: true });
      }

      // Add constraints
      try {
        await qi.addConstraint(stateTable, {
          fields: ["state_code"],
          type: "foreign key",
          name: "fk_pp_state_state_code",
          references: { table: "states", field: "Id" },
          onDelete: "CASCADE",
          onUpdate: "CASCADE"
        });
      } catch (err) {}

      try {
        await qi.addConstraint(stateTable, {
          fields: ["year_approval"],
          type: "foreign key",
          name: "fk_pp_state_year_approval",
          references: { table: "financialYears", field: "Id" },
          onDelete: "SET NULL",
          onUpdate: "CASCADE"
        });
      } catch (err) {}

      try {
        await qi.addConstraint(stateTable, {
          fields: ["new_drop_updated_by"],
          type: "foreign key",
          name: "fk_pp_state_new_drop_user",
          references: { table: "users", field: "Id" },
          onDelete: "SET NULL",
          onUpdate: "CASCADE"
        });
      } catch (err) {}
    }
  },

  async down(queryInterface, Sequelize) {
    // Drop the tables
    await queryInterface.dropTable("physical_progress_central_till_01052025");
    await queryInterface.dropTable("physical_progress_till_01052025");
  }
};
