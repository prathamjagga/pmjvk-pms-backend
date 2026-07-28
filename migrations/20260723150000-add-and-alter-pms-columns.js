"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const qi = queryInterface;
    const transaction = await qi.sequelize.transaction();

    try {
      // Check if pmjvk_features materialized view exists, and drop it
      const [viewCheck] = await qi.sequelize.query(
        `SELECT EXISTS (
          SELECT FROM pg_matviews 
          WHERE matviewname = 'pmjvk_features'
        ) AS exists;`,
        { transaction }
      );
      const viewExisted = viewCheck && viewCheck[0] && viewCheck[0].exists;

      if (viewExisted) {
        console.log("Dropping materialized view pmjvk_features before altering columns...");
        await qi.sequelize.query(`DROP MATERIALIZED VIEW IF EXISTS "pmjvk_features" CASCADE;`, { transaction });
      }

      // Helper function to check if table exists
      const tableExists = async (tableName) => {
        const tables = await qi.showAllTables({ transaction });
        const normalized = tables.map((t) => {
          const name = typeof t === "string" ? t : t.tableName || t.name;
          return String(name).toLowerCase();
        });
        return normalized.includes(String(tableName).toLowerCase());
      };

      // Helper function to describe table
      const describe = async (tableName) => {
        if (!(await tableExists(tableName))) return null;
        return qi.describeTable(tableName, { transaction });
      };

      // Helper function to add column if missing
      const addColumnIfMissing = async (tableName, columnName, definition) => {
        const info = await describe(tableName);
        if (!info || info[columnName]) return;
        console.log(`Adding column "${columnName}" to "${tableName}"...`);
        await qi.addColumn(tableName, columnName, definition, { transaction });
      };

      // Helper function to change column if exists
      const changeColumnIfExists = async (tableName, columnName, definition) => {
        const info = await describe(tableName);
        if (!info || !info[columnName]) return;
        console.log(`Changing column "${columnName}" on "${tableName}"...`);
        await qi.changeColumn(tableName, columnName, definition, { transaction });
      };

      // Helper function to drop constraint if exists
      const dropConstraintIfExists = async (tableName, constraintName) => {
        await qi.sequelize.query(
          `ALTER TABLE "${tableName}" DROP CONSTRAINT IF EXISTS "${constraintName}" CASCADE;`,
          { transaction }
        ).catch(() => {});
      };

      // ─── 1. STATES ─────────────────────────────────────────────────────────
      await addColumnIfMissing("states", "shortName", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("states", "isDeleted", { type: Sequelize.BOOLEAN, defaultValue: false, allowNull: false });

      // ─── 2. DISTRICTS ──────────────────────────────────────────────────────
      await addColumnIfMissing("districts", "distCode", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("districts", "distCodeOld", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("districts", "districtName", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("districts", "adpCode", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("districts", "stateCode", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("districts", "totalMinorityPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("districts", "totalMinorityPercentage", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("districts", "muslimsPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("districts", "christiansPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("districts", "sikhsPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("districts", "buddhistsPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("districts", "jainsPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("districts", "type", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("districts", "isDeleted", { type: Sequelize.BOOLEAN, allowNull: true });

      // Alter DISTRICTS columns to TEXT
      await changeColumnIfExists("districts", "distCode", { type: Sequelize.TEXT, allowNull: true });
      await changeColumnIfExists("districts", "distCodeOld", { type: Sequelize.TEXT, allowNull: true });
      await changeColumnIfExists("districts", "districtName", { type: Sequelize.TEXT, allowNull: true });
      await changeColumnIfExists("districts", "adpCode", { type: Sequelize.TEXT, allowNull: true });
      await changeColumnIfExists("districts", "stateCode", { type: Sequelize.TEXT, allowNull: true });
      await changeColumnIfExists("districts", "type", { type: Sequelize.TEXT, allowNull: true });

      // Drop districts unique constraints
      await dropConstraintIfExists("districts", "districts_districtName_key");
      await dropConstraintIfExists("districts", "districts_districtName_key1");

      // ─── 3. BLOCKS ─────────────────────────────────────────────────────────
      await addColumnIfMissing("blocks", "stateId", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("blocks", "stateCode", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("blocks", "districtCode", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("blocks", "abpCode", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("blocks", "totalMinorityPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("blocks", "totalMinorityPercentage", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("blocks", "muslimsPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("blocks", "christiansPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("blocks", "sikhsPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("blocks", "buddhistsPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("blocks", "jainsPopulation", { type: Sequelize.NUMERIC, allowNull: true });
      await addColumnIfMissing("blocks", "type", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("blocks", "isDeleted", { type: Sequelize.BOOLEAN, allowNull: true });

      // Alter BLOCKS columns to TEXT/NUMERIC
      await changeColumnIfExists("blocks", "stateId", { type: Sequelize.TEXT, allowNull: true });
      await changeColumnIfExists("blocks", "stateCode", { type: Sequelize.TEXT, allowNull: true });
      await changeColumnIfExists("blocks", "districtCode", { type: Sequelize.TEXT, allowNull: true });
      await changeColumnIfExists("blocks", "abpCode", { type: Sequelize.TEXT, allowNull: true });
      await changeColumnIfExists("blocks", "type", { type: Sequelize.TEXT, allowNull: true });

      // Drop blocks unique constraints
      await dropConstraintIfExists("blocks", "blocks_blockName_key");
      await dropConstraintIfExists("blocks", "blocks_blockName_key1");
      await dropConstraintIfExists("blocks", "blocks_blockTownName_key");

      // ─── 4. SECTORS ────────────────────────────────────────────────────────
      await addColumnIfMissing("sectors", "sectorCode", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("sectors", "status", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("sectors", "isDeleted", { type: Sequelize.BOOLEAN, allowNull: true });

      // ─── 5. PROJECT TYPES ──────────────────────────────────────────────────
      await addColumnIfMissing("projectTypes", "legacyId", { type: Sequelize.INTEGER, allowNull: true });

      // ─── 6. PROJECT SUB TYPES ──────────────────────────────────────────────
      await addColumnIfMissing("projectSubTypes", "legacyId", { type: Sequelize.INTEGER, allowNull: true });

      // ─── 7. PQ PROJECT TYPES ───────────────────────────────────────────────
      await addColumnIfMissing("pqProjectTypes", "createdBy", { type: Sequelize.TEXT, allowNull: true });
      await addColumnIfMissing("pqProjectTypes", "isDeleted", { type: Sequelize.BOOLEAN, allowNull: true });

      // ─── 8. SHARING RATIOS ─────────────────────────────────────────────────
      await addColumnIfMissing("sharingRatios", "stateId", { type: Sequelize.TEXT, allowNull: true });

      // ─── 9. PROJECT SCHEMES ────────────────────────────────────────────────
      await addColumnIfMissing("projectSchemes", "lineMinistryId", { type: Sequelize.TEXT, allowNull: true });
      
      // Foreign Key for projectSchemes
      await dropConstraintIfExists("projectSchemes", "projectSchemes_lineMinistryId_fkey");
      await qi.sequelize.query(`
        UPDATE "projectSchemes" SET "lineMinistryId" = NULL 
        WHERE "lineMinistryId" NOT IN (SELECT "Id" FROM "lineMinisteries");
      `, { transaction });
      await qi.sequelize.query(`
        ALTER TABLE "projectSchemes"
        ADD CONSTRAINT "projectSchemes_lineMinistryId_fkey"
        FOREIGN KEY ("lineMinistryId") REFERENCES "lineMinisteries"("Id")
        ON UPDATE CASCADE ON DELETE SET NULL;
      `, { transaction });

      // ─── 10. USERS ─────────────────────────────────────────────────────────
      const userCols = {
        legacyId: { type: Sequelize.INTEGER, allowNull: true },
        alternateEmailId: { type: Sequelize.TEXT, allowNull: true },
        designation: { type: Sequelize.TEXT, allowNull: true },
        nodelOfficerName: { type: Sequelize.TEXT, allowNull: true },
        gender: { type: Sequelize.SMALLINT, allowNull: true },
        userType: { type: Sequelize.INTEGER, allowNull: true },
        userRights: { type: Sequelize.TEXT, allowNull: true },
        status: { type: Sequelize.INTEGER, allowNull: true },
        central: { type: Sequelize.TEXT, allowNull: true },
        lastLogin: { type: Sequelize.TEXT, allowNull: true },
        token: { type: Sequelize.TEXT, allowNull: true },
        passUpdatedCount: { type: Sequelize.TEXT, allowNull: true },
        numLoginFailDateTime: { type: Sequelize.TEXT, allowNull: true },
        isFirst: { type: Sequelize.SMALLINT, allowNull: true },
      };

      for (const [col, def] of Object.entries(userCols)) {
        await addColumnIfMissing("users", col, def);
      }

      // Drop user duplicate unique constraints and phone NOT NULL
      await changeColumnIfExists("users", "phoneNumber", { type: Sequelize.TEXT, allowNull: true });
      await dropConstraintIfExists("users", "users_email_key1");
      await dropConstraintIfExists("users", "users_phoneNumber_key1");
      await dropConstraintIfExists("users", "users_phoneNumber_key2");
      await dropConstraintIfExists("users", "users_username_key1");

      // ─── 11. PROJECTS ──────────────────────────────────────────────────────
      const projCols = {
        tempId: { type: Sequelize.TEXT, allowNull: true },
        unitNo: { type: Sequelize.TEXT, allowNull: true },
        projectRefNo: { type: Sequelize.INTEGER, allowNull: true },
        stateName: { type: Sequelize.TEXT, allowNull: true },
        districtName: { type: Sequelize.TEXT, allowNull: true },
        blockTownName: { type: Sequelize.TEXT, allowNull: true },
        asDate: { type: Sequelize.DATEONLY, allowNull: true },
        ecNumber: { type: Sequelize.TEXT, allowNull: true },
        scNumber: { type: Sequelize.TEXT, allowNull: true },
        fileComputerNumber: { type: Sequelize.TEXT, allowNull: true },
        ecMeetingFirstDate: { type: Sequelize.DATEONLY, allowNull: true },
        ecMeetingFirstDateTest: { type: Sequelize.DATEONLY, allowNull: true },
        ecMeetingSecondDate: { type: Sequelize.DATEONLY, allowNull: true },
        msdpItemsId: { type: Sequelize.INTEGER, allowNull: true },
        refSubItemsId: { type: Sequelize.INTEGER, allowNull: true },
        sameAllUnits: { type: Sequelize.SMALLINT, allowNull: true },
        msdpItemsName: { type: Sequelize.TEXT, allowNull: true },
        refSubItemsName: { type: Sequelize.TEXT, allowNull: true },
        msdpSectorName: { type: Sequelize.TEXT, allowNull: true },
        whetherGirlsCentric: { type: Sequelize.TEXT, allowNull: true },
        droppedUnitsNumber: { type: Sequelize.INTEGER, allowNull: true },
        unitSanctioned: { type: Sequelize.INTEGER, allowNull: true },
        unitsCompleted: { type: Sequelize.INTEGER, allowNull: true },
        unitDropped: { type: Sequelize.INTEGER, allowNull: true },
        workInProgressUnits: { type: Sequelize.INTEGER, allowNull: true },
        unitsNotStarted: { type: Sequelize.INTEGER, allowNull: true },
        unitsFunctional: { type: Sequelize.INTEGER, allowNull: true },
        remarks: { type: Sequelize.TEXT, allowNull: true },
        checkerRemarks: { type: Sequelize.TEXT, allowNull: true },
        approverRemarks: { type: Sequelize.TEXT, allowNull: true },
        returnRemarks: { type: Sequelize.TEXT, allowNull: true },
        ministryRecommendation: { type: Sequelize.TEXT, allowNull: true },
        approvalDate: { type: Sequelize.DATE, allowNull: true },
        refStatusIdProject: { type: Sequelize.TEXT, allowNull: true },
        priority: { type: Sequelize.TEXT, allowNull: true },
        stateRemarks: { type: Sequelize.TEXT, allowNull: true },
        stateDeptRemarks: { type: Sequelize.TEXT, allowNull: true },
        momaRemarks: { type: Sequelize.TEXT, allowNull: true },
        pmuRemarks: { type: Sequelize.TEXT, allowNull: true },
        lineMinistryRemarks: { type: Sequelize.TEXT, allowNull: true },
        scRemarks: { type: Sequelize.TEXT, allowNull: true },
        technicalRemarks: { type: Sequelize.TEXT, allowNull: true },
        quarter1Status: { type: Sequelize.TEXT, allowNull: true },
        quarter2Status: { type: Sequelize.TEXT, allowNull: true },
        quarter3Status: { type: Sequelize.TEXT, allowNull: true },
        quarter4Status: { type: Sequelize.TEXT, allowNull: true },
        deletedAt: { type: Sequelize.DATE, allowNull: true },
        isDeleted: { type: Sequelize.SMALLINT, allowNull: true },
        submittedByProject: { type: Sequelize.INTEGER, allowNull: true },
        principalType: { type: Sequelize.INTEGER, allowNull: true },
        principalDate: { type: Sequelize.DATEONLY, allowNull: true },
        principalRemarks: { type: Sequelize.TEXT, allowNull: true },
        majorInitiativeType: { type: Sequelize.TEXT, allowNull: true },
        majorInitiativeDate: { type: Sequelize.DATE, allowNull: true },
        majorInitiativeRemarks2: { type: Sequelize.TEXT, allowNull: true },
        typeString: { type: Sequelize.TEXT, allowNull: true },
        infrastructureType: { type: Sequelize.TEXT, allowNull: true },
        projectTypeString: { type: Sequelize.TEXT, allowNull: true },
        annualVersion: { type: Sequelize.INTEGER, allowNull: true },
        finalSubmit: { type: Sequelize.INTEGER, allowNull: true },
        finalSubmitDate: { type: Sequelize.DATE, allowNull: true },
        blockId: { type: Sequelize.TEXT, allowNull: true },
        legacyId: { type: Sequelize.INTEGER, allowNull: true },
      };

      for (const [col, def] of Object.entries(projCols)) {
        await addColumnIfMissing("projects", col, def);
      }

      // Widen FK / ID columns to TEXT
      const projFks = [
        "stateId",
        "districtId",
        "blockId",
        "yearApproval",
        "sectorId",
        "projectTypeId",
        "projectSubTypeId",
        "sharingRatioId",
        "refStatusIdProject",
        "createdBy",
        "updatedBy",
      ];
      for (const fk of projFks) {
        await changeColumnIfExists("projects", fk, { type: Sequelize.TEXT, allowNull: true });
      }

      // ─── 12. PROJECT FINANCIAL DETAILS ─────────────────────────────────────
      const finCols = {
        totalProjectCost: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_central_release: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_state_release: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_central_expenditure: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        total_uc_pending: { type: Sequelize.SMALLINT, allowNull: true },
        createdBy: { type: Sequelize.TEXT, allowNull: true },
        updatedBy: { type: Sequelize.TEXT, allowNull: true },
        central_share_bill: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        state_share_bill: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
      };

      for (const [col, def] of Object.entries(finCols)) {
        await addColumnIfMissing("projectFinancialDetails", col, def);
      }

      // ─── 13. PROJECT UNIT DETAILS ──────────────────────────────────────────
      const unitCols = {
        stateId: { type: Sequelize.TEXT, allowNull: true },
        districtId: { type: Sequelize.TEXT, allowNull: true },
        lat: { type: Sequelize.DOUBLE, allowNull: true },
        lng: { type: Sequelize.DOUBLE, allowNull: true },
        unitCode: { type: Sequelize.TEXT, allowNull: true },
        pmjvkUcLegacyId: { type: Sequelize.INTEGER, allowNull: true },
        organization: { type: Sequelize.TEXT, allowNull: true },
        msdpSubdistrictId: { type: Sequelize.INTEGER, allowNull: true },
        districtCode: { type: Sequelize.TEXT, allowNull: true },
        nameOfTheExecutingDepartment: { type: Sequelize.TEXT, allowNull: true },
        blockTownName: { type: Sequelize.TEXT, allowNull: true },
        refLocationTypeId: { type: Sequelize.INTEGER, allowNull: true },
        completeAddress: { type: Sequelize.TEXT, allowNull: true },
        completeAddress12092025: { type: Sequelize.TEXT, allowNull: true },
        deletedAt: { type: Sequelize.DATE, allowNull: true },
        isDeleted: { type: Sequelize.SMALLINT, allowNull: true },
        ecMeetingDate: { type: Sequelize.DATEONLY, allowNull: true },
        centralRelDate1Old: { type: Sequelize.DATEONLY, allowNull: true },
        centralRelDate1: { type: Sequelize.DATEONLY, allowNull: true },
        financialYear1: { type: Sequelize.TEXT, allowNull: true },
        stateRelDate1: { type: Sequelize.DATEONLY, allowNull: true },
        ucPending1: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        centralRelDate2Old: { type: Sequelize.DATEONLY, allowNull: true },
        centralRelDate2: { type: Sequelize.DATEONLY, allowNull: true },
        financialYear2: { type: Sequelize.TEXT, allowNull: true },
        stateRelDate2: { type: Sequelize.DATEONLY, allowNull: true },
        ucPending2: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        centralRelDate3Old: { type: Sequelize.DATEONLY, allowNull: true },
        centralRelDate3: { type: Sequelize.DATEONLY, allowNull: true },
        financialYear3: { type: Sequelize.TEXT, allowNull: true },
        stateRelDate3: { type: Sequelize.DATEONLY, allowNull: true },
        ucPending3: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        centralShare: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        stateShare: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        centralRel1: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        stateRel1: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        expCentralShare1: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        stateAmountRefund1: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        centralRel2: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        stateRel2: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        expCentralShare2: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        stateAmountRefund2: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        centralRel3: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        stateRel3: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        expCentralShare3: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        expTotal: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        expStateTotal: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        udiseCode: { type: Sequelize.TEXT, allowNull: true },
        stateReleaseTotal: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        stateAmountRefund3: { type: Sequelize.DECIMAL(20, 4), allowNull: true },
        droppedUnit: { type: Sequelize.INTEGER, allowNull: true },
        typeString: { type: Sequelize.TEXT, allowNull: true },
        stateRelDate2New: { type: Sequelize.DATEONLY, allowNull: true },
        stateRelDate3New: { type: Sequelize.DATEONLY, allowNull: true },
        likelyNoBeneficiariesProposedFacility: { type: Sequelize.TEXT, allowNull: true },
        likelyNoEmploymentGeneratedFromProposed: { type: Sequelize.TEXT, allowNull: true },
        beneficiaryDetail: { type: Sequelize.TEXT, allowNull: true },
        isNigrani: { type: Sequelize.INTEGER, allowNull: true },
        isGeotagged: { type: Sequelize.INTEGER, allowNull: true },
      };

      for (const [col, def] of Object.entries(unitCols)) {
        await addColumnIfMissing("projectUnitDetails", col, def);
      }

      // ─── 14. PFMS DATA ─────────────────────────────────────────────────────
      await dropConstraintIfExists("pfmsData", "pfmsData_projectId_projectUniqueId_fkey");
      await dropConstraintIfExists("pfmsData", "pfmsData_projectId_fkey");
      
      // Clean up orphaned projectId in pfmsData
      await qi.sequelize.query(`
        UPDATE "pfmsData" SET "projectId" = NULL 
        WHERE "projectId" NOT IN (SELECT "Id" FROM "projects");
      `, { transaction });
      
      await qi.sequelize.query(`
        ALTER TABLE "pfmsData"
        ADD CONSTRAINT "pfmsData_projectId_fkey"
        FOREIGN KEY ("projectId") REFERENCES "projects"("Id")
        ON UPDATE CASCADE ON DELETE SET NULL;
      `, { transaction });

      // ─── 15. SAME-NAME UC / SNA / BILLS ────────────────────────────────────
      const sameNameTables = [
        "msdp_uc_certificate",
        "msdp_submited_uc_certificate",
        "msdp_submited_uc_certificate_post_sna",
        "msdp_sna_fund",
        "msdp_sna_balance",
        "msdp_sna_balance_monthly",
        "pmjvk_bills"
      ];

      for (const tab of sameNameTables) {
        await addColumnIfMissing(tab, "legacyId", { type: Sequelize.INTEGER, allowNull: true });
        await addColumnIfMissing(tab, "id_uuid", { type: Sequelize.STRING(15), allowNull: true });

        // Let's do the UUID conversion ONLY if id is not character varying
        const info = await describe(tab);
        if (info && info["id"] && info["id"].type.toLowerCase().includes("int")) {
          console.log(`Converting ID type from INTEGER to VARCHAR(15) in "${tab}"...`);
          // 1. Drop existing constraints
          await dropConstraintIfExists(tab, `${tab}_pkey`);
          
          // 2. Generate deterministic UUID values in id_uuid from existing integer id
          await qi.sequelize.query(`
            UPDATE "${tab}" SET "id_uuid" = LEFT(MD5(id::text), 15);
          `, { transaction });

          // 3. Drop column id
          await qi.removeColumn(tab, "id", { transaction });

          // 4. Rename id_uuid to id
          await qi.renameColumn(tab, "id_uuid", "id", { transaction });

          // 5. Alter column id to be non-nullable
          await qi.changeColumn(tab, "id", { type: Sequelize.STRING(15), allowNull: false }, { transaction });

          // 6. Re-add Primary Key constraint
          await qi.sequelize.query(`
            ALTER TABLE "${tab}" ADD PRIMARY KEY ("id");
          `, { transaction });
        }
      }

      // Drop not nulls, coerce, and establish FK constraints for same-name tables
      
      // A. msdp_uc_certificate
      await changeColumnIfExists("msdp_uc_certificate", "state_code", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_uc_certificate", "project_id", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_uc_certificate", "created_by", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_uc_certificate", "updated_by", { type: Sequelize.STRING(15), allowNull: true });
      
      await qi.sequelize.query(`UPDATE "msdp_uc_certificate" SET "state_code" = NULL WHERE "state_code" NOT IN (SELECT "Id" FROM "states");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_uc_certificate" SET "project_id" = NULL WHERE "project_id" NOT IN (SELECT "Id" FROM "projects");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_uc_certificate" SET "created_by" = NULL WHERE "created_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_uc_certificate" SET "updated_by" = NULL WHERE "updated_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });

      await dropConstraintIfExists("msdp_uc_certificate", "msdp_uc_certificate_state_code_fkey");
      await dropConstraintIfExists("msdp_uc_certificate", "msdp_uc_certificate_project_id_fkey");
      await dropConstraintIfExists("msdp_uc_certificate", "msdp_uc_certificate_created_by_fkey");
      await dropConstraintIfExists("msdp_uc_certificate", "msdp_uc_certificate_updated_by_fkey");

      await qi.sequelize.query(`
        ALTER TABLE "msdp_uc_certificate"
        ADD CONSTRAINT "msdp_uc_certificate_state_code_fkey" FOREIGN KEY ("state_code") REFERENCES "states"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_uc_certificate_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_uc_certificate_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_uc_certificate_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL;
      `, { transaction });

      // B. msdp_submited_uc_certificate
      await changeColumnIfExists("msdp_submited_uc_certificate", "uc_certificate_id", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_submited_uc_certificate", "created_by", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_submited_uc_certificate", "updated_by", { type: Sequelize.STRING(15), allowNull: true });

      await qi.sequelize.query(`UPDATE "msdp_submited_uc_certificate" SET "uc_certificate_id" = NULL WHERE "uc_certificate_id" NOT IN (SELECT "id" FROM "msdp_uc_certificate");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_submited_uc_certificate" SET "created_by" = NULL WHERE "created_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_submited_uc_certificate" SET "updated_by" = NULL WHERE "updated_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });

      await dropConstraintIfExists("msdp_submited_uc_certificate", "msdp_submited_uc_certificate_uc_cert_fkey");
      await dropConstraintIfExists("msdp_submited_uc_certificate", "msdp_submited_uc_certificate_created_by_fkey");
      await dropConstraintIfExists("msdp_submited_uc_certificate", "msdp_submited_uc_certificate_updated_by_fkey");

      await qi.sequelize.query(`
        ALTER TABLE "msdp_submited_uc_certificate"
        ADD CONSTRAINT "msdp_submited_uc_certificate_uc_cert_fkey" FOREIGN KEY ("uc_certificate_id") REFERENCES "msdp_uc_certificate"("id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_submited_uc_certificate_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_submited_uc_certificate_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL;
      `, { transaction });

      // C. msdp_submited_uc_certificate_post_sna
      await changeColumnIfExists("msdp_submited_uc_certificate_post_sna", "uc_certificate_id", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_submited_uc_certificate_post_sna", "project_id", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_submited_uc_certificate_post_sna", "financial_year", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_submited_uc_certificate_post_sna", "created_by", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_submited_uc_certificate_post_sna", "updated_by", { type: Sequelize.STRING(15), allowNull: true });

      await qi.sequelize.query(`UPDATE "msdp_submited_uc_certificate_post_sna" SET "uc_certificate_id" = NULL WHERE "uc_certificate_id" NOT IN (SELECT "id" FROM "msdp_uc_certificate");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_submited_uc_certificate_post_sna" SET "project_id" = NULL WHERE "project_id" NOT IN (SELECT "Id" FROM "projects");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_submited_uc_certificate_post_sna" SET "financial_year" = NULL WHERE "financial_year" NOT IN (SELECT "Id" FROM "financialYears");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_submited_uc_certificate_post_sna" SET "created_by" = NULL WHERE "created_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_submited_uc_certificate_post_sna" SET "updated_by" = NULL WHERE "updated_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });

      await dropConstraintIfExists("msdp_submited_uc_certificate_post_sna", "msdp_submited_uc_cert_post_sna_uc_cert_fkey");
      await dropConstraintIfExists("msdp_submited_uc_certificate_post_sna", "msdp_submited_uc_cert_post_sna_proj_fkey");
      await dropConstraintIfExists("msdp_submited_uc_certificate_post_sna", "msdp_submited_uc_cert_post_sna_year_fkey");
      await dropConstraintIfExists("msdp_submited_uc_certificate_post_sna", "msdp_submited_uc_cert_post_sna_created_by_fkey");
      await dropConstraintIfExists("msdp_submited_uc_certificate_post_sna", "msdp_submited_uc_cert_post_sna_updated_by_fkey");

      await qi.sequelize.query(`
        ALTER TABLE "msdp_submited_uc_certificate_post_sna"
        ADD CONSTRAINT "msdp_submited_uc_cert_post_sna_uc_cert_fkey" FOREIGN KEY ("uc_certificate_id") REFERENCES "msdp_uc_certificate"("id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_submited_uc_cert_post_sna_proj_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_submited_uc_cert_post_sna_year_fkey" FOREIGN KEY ("financial_year") REFERENCES "financialYears"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_submited_uc_cert_post_sna_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_submited_uc_cert_post_sna_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL;
      `, { transaction });

      // D. msdp_sna_fund
      await changeColumnIfExists("msdp_sna_fund", "msdp_state_id", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_sna_fund", "created_by", { type: Sequelize.STRING(15), allowNull: true });

      await qi.sequelize.query(`UPDATE "msdp_sna_fund" SET "msdp_state_id" = NULL WHERE "msdp_state_id" NOT IN (SELECT "Id" FROM "states");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_sna_fund" SET "created_by" = NULL WHERE "created_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });

      await dropConstraintIfExists("msdp_sna_fund", "msdp_sna_fund_state_fkey");
      await dropConstraintIfExists("msdp_sna_fund", "msdp_sna_fund_created_by_fkey");

      await qi.sequelize.query(`
        ALTER TABLE "msdp_sna_fund"
        ADD CONSTRAINT "msdp_sna_fund_state_fkey" FOREIGN KEY ("msdp_state_id") REFERENCES "states"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_sna_fund_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL;
      `, { transaction });

      // E. msdp_sna_balance
      await changeColumnIfExists("msdp_sna_balance", "state", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_sna_balance", "year", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_sna_balance", "created_by", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_sna_balance", "updated_by", { type: Sequelize.STRING(15), allowNull: true });

      await qi.sequelize.query(`UPDATE "msdp_sna_balance" SET "state" = NULL WHERE "state" NOT IN (SELECT "Id" FROM "states");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_sna_balance" SET "year" = NULL WHERE "year" NOT IN (SELECT "Id" FROM "financialYears");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_sna_balance" SET "created_by" = NULL WHERE "created_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_sna_balance" SET "updated_by" = NULL WHERE "updated_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });

      await dropConstraintIfExists("msdp_sna_balance", "msdp_sna_balance_state_fkey");
      await dropConstraintIfExists("msdp_sna_balance", "msdp_sna_balance_year_fkey");
      await dropConstraintIfExists("msdp_sna_balance", "msdp_sna_balance_created_by_fkey");
      await dropConstraintIfExists("msdp_sna_balance", "msdp_sna_balance_updated_by_fkey");

      await qi.sequelize.query(`
        ALTER TABLE "msdp_sna_balance"
        ADD CONSTRAINT "msdp_sna_balance_state_fkey" FOREIGN KEY ("state") REFERENCES "states"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_sna_balance_year_fkey" FOREIGN KEY ("year") REFERENCES "financialYears"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_sna_balance_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_sna_balance_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL;
      `, { transaction });

      // F. msdp_sna_balance_monthly
      await changeColumnIfExists("msdp_sna_balance_monthly", "state_code", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_sna_balance_monthly", "created_by", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("msdp_sna_balance_monthly", "updated_by", { type: Sequelize.STRING(15), allowNull: true });

      await qi.sequelize.query(`UPDATE "msdp_sna_balance_monthly" SET "state_code" = NULL WHERE "state_code" NOT IN (SELECT "Id" FROM "states");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_sna_balance_monthly" SET "created_by" = NULL WHERE "created_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });
      await qi.sequelize.query(`UPDATE "msdp_sna_balance_monthly" SET "updated_by" = NULL WHERE "updated_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });

      await dropConstraintIfExists("msdp_sna_balance_monthly", "msdp_sna_balance_monthly_state_fkey");
      await dropConstraintIfExists("msdp_sna_balance_monthly", "msdp_sna_balance_monthly_created_by_fkey");
      await dropConstraintIfExists("msdp_sna_balance_monthly", "msdp_sna_balance_monthly_updated_by_fkey");

      await qi.sequelize.query(`
        ALTER TABLE "msdp_sna_balance_monthly"
        ADD CONSTRAINT "msdp_sna_balance_monthly_state_fkey" FOREIGN KEY ("state_code") REFERENCES "states"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_sna_balance_monthly_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "msdp_sna_balance_monthly_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL;
      `, { transaction });

      // G. pmjvk_bills
      await changeColumnIfExists("pmjvk_bills", "project_id", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("pmjvk_bills", "state_code", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("pmjvk_bills", "disct_code", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("pmjvk_bills", "created_by", { type: Sequelize.STRING(15), allowNull: true });
      await changeColumnIfExists("pmjvk_bills", "updated_by", { type: Sequelize.STRING(15), allowNull: true });

      await qi.sequelize.query(`UPDATE "pmjvk_bills" SET "project_id" = NULL WHERE "project_id" NOT IN (SELECT "Id" FROM "projects");`, { transaction });
      await qi.sequelize.query(`UPDATE "pmjvk_bills" SET "state_code" = NULL WHERE "state_code" NOT IN (SELECT "Id" FROM "states");`, { transaction });
      await qi.sequelize.query(`UPDATE "pmjvk_bills" SET "disct_code" = NULL WHERE "disct_code" NOT IN (SELECT "Id" FROM "districts");`, { transaction });
      await qi.sequelize.query(`UPDATE "pmjvk_bills" SET "created_by" = NULL WHERE "created_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });
      await qi.sequelize.query(`UPDATE "pmjvk_bills" SET "updated_by" = NULL WHERE "updated_by" NOT IN (SELECT "Id" FROM "users");`, { transaction });

      await dropConstraintIfExists("pmjvk_bills", "pmjvk_bills_proj_fkey");
      await dropConstraintIfExists("pmjvk_bills", "pmjvk_bills_state_fkey");
      await dropConstraintIfExists("pmjvk_bills", "pmjvk_bills_dist_fkey");
      await dropConstraintIfExists("pmjvk_bills", "pmjvk_bills_created_by_fkey");
      await dropConstraintIfExists("pmjvk_bills", "pmjvk_bills_updated_by_fkey");

      await qi.sequelize.query(`
        ALTER TABLE "pmjvk_bills"
        ADD CONSTRAINT "pmjvk_bills_proj_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "pmjvk_bills_state_fkey" FOREIGN KEY ("state_code") REFERENCES "states"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "pmjvk_bills_dist_fkey" FOREIGN KEY ("disct_code") REFERENCES "districts"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "pmjvk_bills_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL,
        ADD CONSTRAINT "pmjvk_bills_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("Id") ON UPDATE CASCADE ON DELETE SET NULL;
      `, { transaction });

      // ─── 16. MOTHER SANCTION ───────────────────────────────────────────────
      await dropConstraintIfExists("motherSanction", "motherSanction_financialYear_fkey");
      await dropConstraintIfExists("motherSanction", "motherSanction_stateId_fkey");

      await qi.sequelize.query(`UPDATE "motherSanction" SET "stateId" = NULL WHERE "stateId" NOT IN (SELECT "Id" FROM "states");`, { transaction });
      await qi.sequelize.query(`UPDATE "motherSanction" SET "financialYear" = NULL WHERE "financialYear" NOT IN (SELECT "Id" FROM "financialYears");`, { transaction });

      await qi.sequelize.query(`
        ALTER TABLE "motherSanction"
        ADD CONSTRAINT "motherSanction_financialYear_fkey" FOREIGN KEY ("financialYear") REFERENCES "financialYears"("Id") ON UPDATE CASCADE ON DELETE CASCADE,
        ADD CONSTRAINT "motherSanction_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES "states"("Id") ON UPDATE CASCADE ON DELETE CASCADE;
      `, { transaction });

      if (viewExisted) {
        console.log("Recreating materialized view pmjvk_features and its indexes...");
        await qi.sequelize.query(`
          CREATE MATERIALIZED VIEW IF NOT EXISTS "pmjvk_features" AS
          WITH unit_agg AS (
                   SELECT pud."projectId",
                      min(
                          CASE
                              WHEN pud."ecMeetingDate" >= '2000-01-01'::date AND pud."ecMeetingDate" <= CURRENT_DATE THEN pud."ecMeetingDate"
                              ELSE NULL::date
                          END) AS earliest_unit_ec_date,
                      min(
                          CASE
                              WHEN pud."centralRelDate1" >= '2000-01-01'::date AND pud."centralRelDate1" <= CURRENT_DATE THEN pud."centralRelDate1"
                              ELSE NULL::date
                          END) AS earliest_release_date,
                      max(GREATEST(
                          CASE
                              WHEN pud."centralRelDate1" >= '2000-01-01'::date AND pud."centralRelDate1" <= CURRENT_DATE THEN pud."centralRelDate1"
                              ELSE NULL::date
                          END,
                          CASE
                              WHEN pud."centralRelDate2" >= '2000-01-01'::date AND pud."centralRelDate2" <= CURRENT_DATE THEN pud."centralRelDate2"
                              ELSE NULL::date
                          END,
                          CASE
                              WHEN pud."centralRelDate3" >= '2000-01-01'::date AND pud."centralRelDate3" <= CURRENT_DATE THEN pud."centralRelDate3"
                              ELSE NULL::date
                          END)) AS last_release_date,
                      sum(COALESCE(pud."expCentralShare1", 0::numeric) + COALESCE(pud."expCentralShare2", 0::numeric) + COALESCE(pud."expCentralShare3", 0::numeric)) AS unit_total_expenditure,
                      sum(COALESCE(pud."centralShare", 0::numeric)) AS unit_central_share,
                      sum(COALESCE(pud."noOfUnitsCompleted", 0)) AS unit_completed,
                      sum(COALESCE(pud."noOfUnitsWorkInProgress", 0)) AS unit_wip,
                      sum(COALESCE(pud."noOfUnitsNotStarted", 0)) AS unit_not_started,
                      count(*) AS unit_count
                     FROM "projectUnitDetails" pud
                    WHERE pud."isDeleted" = 0 OR pud."isDeleted" IS NULL
                    GROUP BY pud."projectId"
                  ), date_resolved AS (
                   SELECT p_1."Id" AS project_id,
                      COALESCE(
                          CASE
                              WHEN p_1.ec_meeting_date >= '2000-01-01'::date AND p_1.ec_meeting_date <= CURRENT_DATE THEN p_1.ec_meeting_date
                              ELSE NULL::date
                          END, ua_1.earliest_release_date, make_date(fy."startYear", 4, 1), p_1."createdAt"::date) AS effective_start_date,
                          CASE
                              WHEN COALESCE(p_1."unitsCompleted"::numeric, ua_1.unit_completed::numeric, 0::numeric) >= GREATEST(COALESCE(p_1."nUnits", 0::numeric) - GREATEST(COALESCE(p_1."unitDropped", 0))::numeric, 0::numeric) AND COALESCE(p_1."nUnits", 0::numeric) > 0::numeric THEN LEAST(p_1."updatedAt"::date, CURRENT_DATE)
                              ELSE CURRENT_DATE
                          END AS effective_end_date,
                          CASE
                              WHEN p_1.ec_meeting_date >= '2000-01-01'::date AND p_1.ec_meeting_date <= CURRENT_DATE THEN 'ec_meeting_date'::text
                              WHEN ua_1.earliest_release_date IS NOT NULL THEN 'first_release_date'::text
                              WHEN fy."startYear" IS NOT NULL THEN 'financial_year'::text
                              ELSE 'created_at'::text
                          END AS date_source,
                      ua_1.last_release_date
                     FROM projects p_1
                       LEFT JOIN "financialYears" fy ON fy."Id"::text = p_1."yearApproval"::text
                       LEFT JOIN unit_agg ua_1 ON ua_1."projectId"::text = p_1."Id"::text
                    WHERE p_1."isDeleted" = 0
                  ), financials_resolved AS (
                   SELECT p_1."Id" AS project_id,
                          CASE
                              WHEN COALESCE(f."centralSupport", 0::double precision) > 0::double precision THEN f."centralSupport"
                              ELSE COALESCE(ua_1.unit_central_share, 0::numeric)::double precision
                          END AS central_share,
                          CASE
                              WHEN COALESCE(f.total_central_expenditure, 0::double precision) > 0::double precision THEN f.total_central_expenditure
                              WHEN COALESCE(f.total_central_release, 0::double precision) > 0::double precision THEN f.total_central_release
                              ELSE COALESCE(ua_1.unit_total_expenditure, 0::numeric)::double precision
                          END AS total_expenditure,
                          CASE
                              WHEN COALESCE(f.total_central_expenditure, 0::double precision) > 0::double precision THEN 'central_expenditure'::text
                              WHEN COALESCE(f.total_central_release, 0::double precision) > 0::double precision THEN 'central_release'::text
                              ELSE 'unit_installments'::text
                          END AS expenditure_source
                     FROM projects p_1
                       LEFT JOIN "projectFinancialDetails" f ON f."projectId"::text = p_1."Id"::text
                       LEFT JOIN unit_agg ua_1 ON ua_1."projectId"::text = p_1."Id"::text
                    WHERE p_1."isDeleted" = 0
                  )
           SELECT p."Id" AS project_id,
              dr.effective_start_date,
              dr.effective_end_date,
              dr.date_source,
              dr.last_release_date,
              fr.expenditure_source,
                  CASE
                      WHEN p."derivedProjectPhysicalStatus" IS NOT NULL THEN p."derivedProjectPhysicalStatus"::text = 'Completed'::text
                      ELSE COALESCE(p."unitsCompleted"::numeric, ua.unit_completed::numeric, 0::numeric) >= GREATEST(COALESCE(p."nUnits", 0::numeric) - GREATEST(COALESCE(p."unitDropped", 0), COALESCE(p."droppedUnitsNumber", 0))::numeric, 0::numeric) AND COALESCE(p."nUnits", 0::numeric) > 0::numeric
                  END AS is_completed,
              GREATEST(EXTRACT(epoch FROM age(dr.effective_end_date::timestamp with time zone, dr.effective_start_date::timestamp with time zone)) / 2592000.0, 1.0)::numeric(10,2) AS project_age_months,
                  CASE
                      WHEN fr.central_share > 0::double precision THEN LEAST(fr.total_expenditure::numeric / NULLIF(fr.central_share, 0::double precision)::numeric, 1.0)
                      ELSE 0.0
                  END::numeric(8,6) AS fund_utilization,
              GREATEST(fr.central_share - fr.total_expenditure, 0::double precision)::numeric(18,2) AS remaining_fund,
                  CASE
                      WHEN COALESCE(p."nUnits", 0::numeric) > 0::numeric AND p."unitsCompleted" IS NOT NULL THEN LEAST(p."unitsCompleted"::numeric / NULLIF(GREATEST(COALESCE(p."nUnits", 0::numeric) - GREATEST(COALESCE(p."unitDropped", 0))::numeric, 1::numeric), 0::numeric), 1.0)
                      WHEN (COALESCE(ua.unit_completed, 0::bigint) + COALESCE(ua.unit_wip, 0::bigint) + COALESCE(ua.unit_not_started, 0::bigint)) > 0 THEN LEAST(COALESCE(ua.unit_completed, 0::bigint)::numeric / NULLIF(COALESCE(ua.unit_completed, 0::bigint) + COALESCE(ua.unit_wip, 0::bigint) + COALESCE(ua.unit_not_started, 0::bigint), 0)::numeric, 1.0)
                      ELSE 0.0
                  END::numeric(8,6) AS completion_ratio,
              GREATEST(fr.total_expenditure / NULLIF(GREATEST(EXTRACT(epoch FROM age(dr.effective_end_date::timestamp with time zone, dr.effective_start_date::timestamp with time zone)) / 2592000.0, 1.0), 0::numeric)::double precision, 1.0::double precision)::numeric(18,2) AS monthly_avg_expenditure,
              COALESCE(ua.unit_count, 0::bigint)::integer AS unit_count
             FROM projects p
               LEFT JOIN unit_agg ua ON ua."projectId"::text = p."Id"::text
               LEFT JOIN date_resolved dr ON dr.project_id::text = p."Id"::text
               LEFT JOIN financials_resolved fr ON fr.project_id::text = p."Id"::text
            WHERE p."isDeleted" = 0 AND fr.central_share > 0::double precision AND dr.effective_start_date IS NOT NULL
          WITH DATA;
        `, { transaction });

        // Recreate indexes
        await qi.sequelize.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_pmjvk_features_project_id" ON "pmjvk_features" USING btree (project_id);`, { transaction });
        await qi.sequelize.query(`CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_completion" ON "pmjvk_features" USING btree (completion_ratio);`, { transaction });
        await qi.sequelize.query(`CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_date_source" ON "pmjvk_features" USING btree (date_source);`, { transaction });
        await qi.sequelize.query(`CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_exp_source" ON "pmjvk_features" USING btree (expenditure_source);`, { transaction });
        await qi.sequelize.query(`CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_fund_util" ON "pmjvk_features" USING btree (fund_utilization);`, { transaction });
        await qi.sequelize.query(`CREATE INDEX IF NOT EXISTS "idx_pmjvk_features_is_completed" ON "pmjvk_features" USING btree (is_completed);`, { transaction });
      }

      await transaction.commit();
      console.log("PMS database migration successfully applied.");
    } catch (error) {
      if (transaction) await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface, Sequelize) {
    // Reverse/cleanup actions could be implemented here as needed
  },
};
