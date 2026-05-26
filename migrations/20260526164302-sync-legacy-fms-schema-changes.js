"use strict";

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const qi = queryInterface;
    const sequelize = qi.sequelize;

    const tableExists = async (tableName) => {
      const tables = await qi.showAllTables();
      const normalized = tables.map((t) => {
        const name = typeof t === "string" ? t : t.tableName || t.name;
        return String(name).toLowerCase();
      });
      return normalized.includes(String(tableName).toLowerCase());
    };

    const describe = async (tableName) => {
      if (!(await tableExists(tableName))) return null;
      return qi.describeTable(tableName);
    };

    const addColumnIfMissing = async (tableName, columnName, definition) => {
      const info = await describe(tableName);
      if (!info || info[columnName]) return;
      await qi.addColumn(tableName, columnName, definition);
    };

    const changeColumnIfExists = async (tableName, columnName, definition) => {
      const info = await describe(tableName);
      if (!info || !info[columnName]) return;
      await qi.changeColumn(tableName, columnName, definition);
    };

    const quoteTable = (tableName) => {
      const quoted = [
        "projectSchemes",
        "pqProjectTypes",
        "projectFinancialDetails",
        "projectUnitDetails",
        "projects",
      ];
      return quoted.includes(tableName) ? `"${tableName}"` : tableName;
    };

    const dropConstraintIfExists = async (tableName, constraintName) => {
      await sequelize.query(
        `ALTER TABLE ${quoteTable(tableName)} DROP CONSTRAINT IF EXISTS "${constraintName}";`
      );
    };

    // ─── states ───────────────────────────────────────────────
    await addColumnIfMissing("states", "shortName", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await addColumnIfMissing("states", "isDeleted", {
      type: Sequelize.BOOLEAN,
      allowNull: true,
    });

    // ─── districts ────────────────────────────────────────────
    await changeColumnIfExists("districts", "districtCode", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await changeColumnIfExists("districts", "stateId", {
      type: Sequelize.TEXT,
      allowNull: false,
    });
    await addColumnIfMissing("districts", "districtName", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await addColumnIfMissing("districts", "adpCode", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await addColumnIfMissing("districts", "stateCode", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await addColumnIfMissing("districts", "isDeleted", {
      type: Sequelize.BOOLEAN,
      allowNull: true,
    });
    await dropConstraintIfExists("districts", "districts_name_key");

    // ─── blocks ───────────────────────────────────────────────
    await dropConstraintIfExists("blocks", "blocks_label_key");
    for (const col of ["blockCode", "districtCode", "stateCode", "abpCode"]) {
      await addColumnIfMissing("blocks", col, {
        type: Sequelize.TEXT,
        allowNull: true,
      });
      await changeColumnIfExists("blocks", col, {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }

    // ─── sectors ──────────────────────────────────────────────
    await addColumnIfMissing("sectors", "sectorCode", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await addColumnIfMissing("sectors", "status", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await addColumnIfMissing("sectors", "isDeleted", {
      type: Sequelize.BOOLEAN,
      allowNull: true,
    });

    // ─── pqProjectTypes ───────────────────────────────────────
    await addColumnIfMissing("pqProjectTypes", "createdBy", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await addColumnIfMissing("pqProjectTypes", "isDeleted", {
      type: Sequelize.BOOLEAN,
      allowNull: true,
    });

    // ─── projectSchemes ───────────────────────────────────────
    await changeColumnIfExists("projectSchemes", "name", {
      type: Sequelize.TEXT,
      allowNull: false,
    });
    await changeColumnIfExists("projectSchemes", "label", {
      type: Sequelize.TEXT,
      allowNull: false,
    });

    // ─── users ────────────────────────────────────────────────
    const userColumns = {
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
    for (const [col, def] of Object.entries(userColumns)) {
      await addColumnIfMissing("users", col, def);
    }
    await changeColumnIfExists("users", "phoneNumber", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    for (const c of [
      "users_email_key1",
      "users_phoneNumber_key1",
      "users_phoneNumber_key2",
      "users_username_key1",
    ]) {
      await dropConstraintIfExists("users", c);
    }

    // ─── projects ─────────────────────────────────────────────
    const projectNewColumns = {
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
      sameAllUnits: { type: Sequelize.SMALLINT, allowNull: true },
      msdpItemsName: { type: Sequelize.TEXT, allowNull: true },
      refSubItemsName: { type: Sequelize.TEXT, allowNull: true },
      msdpSectorName: { type: Sequelize.TEXT, allowNull: true },
      whetherGirlsCentric: { type: Sequelize.TEXT, allowNull: true },
      droppedUnitsNumber: { type: Sequelize.INTEGER, allowNull: true },
      unitSanctioned: { type: Sequelize.INTEGER, allowNull: true },
      unitsCompleted: { type: Sequelize.INTEGER, allowNull: true },
      workInProgressUnits: { type: Sequelize.INTEGER, allowNull: true },
      unitsNotStarted: { type: Sequelize.INTEGER, allowNull: true },
      unitsFunctional: { type: Sequelize.INTEGER, allowNull: true },
      remarks: { type: Sequelize.TEXT, allowNull: true },
      checkerRemarks: { type: Sequelize.TEXT, allowNull: true },
      approverRemarks: { type: Sequelize.TEXT, allowNull: true },
      returnRemarks: { type: Sequelize.TEXT, allowNull: true },
      ministryRecommendation: { type: Sequelize.TEXT, allowNull: true },
      approvalDate: { type: Sequelize.DATE, allowNull: true },
      refStatusIdProject: { type: Sequelize.INTEGER, allowNull: true },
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
      projectTypeString: { type: Sequelize.TEXT, allowNull: true },
      annualVersion: { type: Sequelize.INTEGER, allowNull: true },
      finalSubmit: { type: Sequelize.INTEGER, allowNull: true },
      finalSubmitDate: { type: Sequelize.DATE, allowNull: true },
      legacyId: { type: Sequelize.INTEGER, allowNull: true },
    };
    for (const [col, def] of Object.entries(projectNewColumns)) {
      await addColumnIfMissing("projects", col, def);
    }
    for (const col of [
      "projectUniqueId",
      "projectName",
      "stateName",
      "districtName",
      "blockTownName",
      "lat",
      "lng",
      "createdBy",
      "updatedBy",
      "ecNumber",
      "scNumber",
    ]) {
      await changeColumnIfExists("projects", col, {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }

    // ─── projectFinancialDetails ──────────────────────────────
    await addColumnIfMissing("projectFinancialDetails", "total_uc_pending", {
      type: Sequelize.SMALLINT,
      allowNull: true,
    });

    // ─── projectUnitDetails ───────────────────────────────────
    const unitColumns = {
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
      ucPending1: { type: Sequelize.DECIMAL, allowNull: true },
      centralRelDate2Old: { type: Sequelize.DATEONLY, allowNull: true },
      centralRelDate2: { type: Sequelize.DATEONLY, allowNull: true },
      financialYear2: { type: Sequelize.TEXT, allowNull: true },
      stateRelDate2: { type: Sequelize.DATEONLY, allowNull: true },
      ucPending2: { type: Sequelize.DECIMAL, allowNull: true },
      centralRelDate3Old: { type: Sequelize.DATEONLY, allowNull: true },
      centralRelDate3: { type: Sequelize.DATEONLY, allowNull: true },
      financialYear3: { type: Sequelize.TEXT, allowNull: true },
      stateRelDate3: { type: Sequelize.DATEONLY, allowNull: true },
      ucPending3: { type: Sequelize.DECIMAL, allowNull: true },
      centralShare: { type: Sequelize.DECIMAL, allowNull: true },
      stateShare: { type: Sequelize.DECIMAL, allowNull: true },
      centralRel1: { type: Sequelize.DECIMAL, allowNull: true },
      stateRel1: { type: Sequelize.DECIMAL, allowNull: true },
      expCentralShare1: { type: Sequelize.DECIMAL, allowNull: true },
      stateAmountRefund1: { type: Sequelize.DECIMAL, allowNull: true },
      centralRel2: { type: Sequelize.DECIMAL, allowNull: true },
      stateRel2: { type: Sequelize.DECIMAL, allowNull: true },
      expCentralShare2: { type: Sequelize.DECIMAL, allowNull: true },
      stateAmountRefund2: { type: Sequelize.DECIMAL, allowNull: true },
      centralRel3: { type: Sequelize.DECIMAL, allowNull: true },
      stateRel3: { type: Sequelize.DECIMAL, allowNull: true },
      expCentralShare3: { type: Sequelize.DECIMAL, allowNull: true },
      expTotal: { type: Sequelize.DECIMAL, allowNull: true },
      expStateTotal: { type: Sequelize.DECIMAL, allowNull: true },
      udiseCode: { type: Sequelize.TEXT, allowNull: true },
      stateReleaseTotal: { type: Sequelize.DECIMAL, allowNull: true },
      stateAmountRefund3: { type: Sequelize.DECIMAL, allowNull: true },
      droppedUnit: { type: Sequelize.INTEGER, allowNull: true },
      typeString: { type: Sequelize.TEXT, allowNull: true },
      stateRelDate2New: { type: Sequelize.DATEONLY, allowNull: true },
      stateRelDate3New: { type: Sequelize.DATEONLY, allowNull: true },
      likelyNoBeneficiariesProposedFacility: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      likelyNoEmploymentGeneratedFromProposed: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      beneficiaryDetail: { type: Sequelize.TEXT, allowNull: true },
    };
    for (const [col, def] of Object.entries(unitColumns)) {
      await addColumnIfMissing("projectUnitDetails", col, def);
    }

    // ─── msdp_uc_certificate ──────────────────────────────────
    if (!(await tableExists("msdp_uc_certificate"))) {
      await qi.createTable("msdp_uc_certificate", {
        id: { type: Sequelize.INTEGER, allowNull: false, primaryKey: true },
        project_id: { type: Sequelize.STRING(150), allowNull: true },
        pmjvk_uc_legacy_id: { type: Sequelize.INTEGER, allowNull: true },
        state_code: { type: Sequelize.INTEGER, allowNull: true },
        unit_cost: { type: Sequelize.DECIMAL, allowNull: true },
        central_share: { type: Sequelize.DECIMAL, allowNull: true },
        total_cost: { type: Sequelize.DECIMAL, allowNull: true },
        old_uc_received: { type: Sequelize.DECIMAL, allowNull: true },
        total_uc_received: { type: Sequelize.DECIMAL, allowNull: true },
        total_uc_received_state: { type: Sequelize.DECIMAL, allowNull: true },
        old_uc_received_state: { type: Sequelize.DECIMAL, allowNull: true },
        total_uc_before_reconcile: { type: Sequelize.DECIMAL, allowNull: true },
        total_uc_received_u: { type: Sequelize.DECIMAL, allowNull: true },
        total_uc_received_old: { type: Sequelize.DECIMAL, allowNull: true },
        total_uc_pending: { type: Sequelize.DECIMAL, allowNull: true },
        total_uc_pending_old: { type: Sequelize.DECIMAL, allowNull: true },
        uc_document: { type: Sequelize.TEXT, allowNull: true },
        total_expenditure: { type: Sequelize.DECIMAL, allowNull: true },
        total_expenditure_old: { type: Sequelize.DECIMAL, allowNull: true },
        remark: { type: Sequelize.TEXT, allowNull: true },
        remark_ministry: { type: Sequelize.TEXT, allowNull: true },
        created_by: { type: Sequelize.BIGINT, allowNull: true },
        created_at: { type: Sequelize.DATE, allowNull: true },
        updated_by: { type: Sequelize.BIGINT, allowNull: true },
        updated_at: { type: Sequelize.DATE, allowNull: true },
        deleted_at: { type: Sequelize.DATE, allowNull: true },
        is_deleted: { type: Sequelize.SMALLINT, allowNull: true },
        status: { type: Sequelize.SMALLINT, allowNull: true },
        reconcile_status: { type: Sequelize.SMALLINT, allowNull: true },
      });
    }

    // ─── msdp_submited_uc_certificate_post_sna ─────────────────
    if (!(await tableExists("msdp_submited_uc_certificate_post_sna"))) {
      await qi.createTable("msdp_submited_uc_certificate_post_sna", {
        id: { type: Sequelize.INTEGER, allowNull: false, primaryKey: true },
        uc_certificate_id: { type: Sequelize.INTEGER, allowNull: true },
        rand_number: { type: Sequelize.INTEGER, allowNull: true },
        project_id: {
          type: Sequelize.STRING(255),
          allowNull: true,
          defaultValue: null,
        },
        pmjvk_uc_legacy_id: { type: Sequelize.INTEGER, allowNull: true },
        financial_year: {
          type: Sequelize.STRING(255),
          allowNull: true,
          defaultValue: null,
        },
        new_uc_received: {
          type: Sequelize.STRING(100),
          allowNull: true,
          defaultValue: null,
        },
        new_uc_received_old: {
          type: Sequelize.STRING(100),
          allowNull: true,
          defaultValue: null,
        },
        amount_refund_state: { type: Sequelize.DECIMAL, allowNull: true },
        state_exp_from_sna: { type: Sequelize.DECIMAL, allowNull: true },
        state_exp_from_sna_old: { type: Sequelize.DECIMAL, allowNull: true },
        fund_sna_opening: { type: Sequelize.DECIMAL, allowNull: true },
        fund_sna_closing: { type: Sequelize.DECIMAL, allowNull: true },
        fund_sna_date: {
          type: Sequelize.STRING(255),
          allowNull: true,
          defaultValue: null,
        },
        total_uc_submitted: { type: Sequelize.DECIMAL, allowNull: true },
        bank_ac_statement_financial_year_doc: {
          type: Sequelize.TEXT,
          allowNull: true,
        },
        challan_doc_state_deposit_interest_cfi: {
          type: Sequelize.TEXT,
          allowNull: true,
        },
        state_release_against_central_share_doc: {
          type: Sequelize.TEXT,
          allowNull: true,
        },
        uc_document: { type: Sequelize.TEXT, allowNull: true },
        signed_uc_doc: { type: Sequelize.TEXT, allowNull: true },
        created_by: { type: Sequelize.BIGINT, allowNull: false },
        created_at: { type: Sequelize.DATE, allowNull: true },
        updated_by: { type: Sequelize.BIGINT, allowNull: true },
        updated_at: { type: Sequelize.DATE, allowNull: true },
        final_submitted_date: { type: Sequelize.DATE, allowNull: true },
        app_rejected_date: { type: Sequelize.DATE, allowNull: true },
        deleted_at: { type: Sequelize.DATE, allowNull: true },
        is_deleted: {
          type: Sequelize.SMALLINT,
          allowNull: true,
          defaultValue: 0,
        },
        status: {
          type: Sequelize.SMALLINT,
          allowNull: true,
          defaultValue: -1,
        },
        remarks: { type: Sequelize.TEXT, allowNull: true },
      });
    }
  },

  async down(queryInterface) {
    const qi = queryInterface;
    const dropTableIfExists = async (tableName) => {
      await qi.sequelize.query(
        `DROP TABLE IF EXISTS "${tableName}" CASCADE;`
      );
    };

    await dropTableIfExists("msdp_submited_uc_certificate_post_sna");
    await dropTableIfExists("msdp_uc_certificate");

    const removeColumnIfExists = async (tableName, columnName) => {
      try {
        const info = await qi.describeTable(tableName);
        if (info[columnName]) {
          await qi.removeColumn(tableName, columnName);
        }
      } catch {
        // table may not exist
      }
    };

    const stateCols = ["shortName", "isDeleted"];
    for (const c of stateCols) await removeColumnIfExists("states", c);

    const districtCols = [
      "districtName",
      "adpCode",
      "stateCode",
      "isDeleted",
    ];
    for (const c of districtCols) await removeColumnIfExists("districts", c);

    const sectorCols = ["sectorCode", "status", "isDeleted"];
    for (const c of sectorCols) await removeColumnIfExists("sectors", c);

    const pqCols = ["createdBy", "isDeleted"];
    for (const c of pqCols) await removeColumnIfExists("pqProjectTypes", c);

    const userCols = [
      "legacyId",
      "alternateEmailId",
      "designation",
      "nodelOfficerName",
      "gender",
      "userType",
      "userRights",
      "status",
      "central",
      "lastLogin",
      "token",
      "passUpdatedCount",
      "numLoginFailDateTime",
      "isFirst",
    ];
    for (const c of userCols) await removeColumnIfExists("users", c);

    await removeColumnIfExists("projectFinancialDetails", "total_uc_pending");

    const projectCols = [
      "tempId",
      "unitNo",
      "projectRefNo",
      "stateName",
      "districtName",
      "blockTownName",
      "asDate",
      "ecNumber",
      "scNumber",
      "fileComputerNumber",
      "ecMeetingFirstDate",
      "ecMeetingFirstDateTest",
      "ecMeetingSecondDate",
      "sameAllUnits",
      "msdpItemsName",
      "refSubItemsName",
      "msdpSectorName",
      "whetherGirlsCentric",
      "droppedUnitsNumber",
      "unitSanctioned",
      "unitsCompleted",
      "workInProgressUnits",
      "unitsNotStarted",
      "unitsFunctional",
      "remarks",
      "checkerRemarks",
      "approverRemarks",
      "returnRemarks",
      "ministryRecommendation",
      "approvalDate",
      "refStatusIdProject",
      "priority",
      "stateRemarks",
      "stateDeptRemarks",
      "momaRemarks",
      "pmuRemarks",
      "lineMinistryRemarks",
      "scRemarks",
      "technicalRemarks",
      "quarter1Status",
      "quarter2Status",
      "quarter3Status",
      "quarter4Status",
      "deletedAt",
      "isDeleted",
      "submittedByProject",
      "principalType",
      "principalDate",
      "principalRemarks",
      "majorInitiativeType",
      "majorInitiativeDate",
      "majorInitiativeRemarks2",
      "typeString",
      "projectTypeString",
      "annualVersion",
      "finalSubmit",
      "finalSubmitDate",
      "legacyId",
    ];
    for (const c of projectCols) await removeColumnIfExists("projects", c);

    const unitCols = Object.keys({
      unitCode: 1,
      pmjvkUcLegacyId: 1,
      organization: 1,
      msdpSubdistrictId: 1,
      districtCode: 1,
      nameOfTheExecutingDepartment: 1,
      blockTownName: 1,
      refLocationTypeId: 1,
      completeAddress: 1,
      completeAddress12092025: 1,
      deletedAt: 1,
      isDeleted: 1,
      ecMeetingDate: 1,
      centralRelDate1Old: 1,
      centralRelDate1: 1,
      financialYear1: 1,
      stateRelDate1: 1,
      ucPending1: 1,
      centralRelDate2Old: 1,
      centralRelDate2: 1,
      financialYear2: 1,
      stateRelDate2: 1,
      ucPending2: 1,
      centralRelDate3Old: 1,
      centralRelDate3: 1,
      financialYear3: 1,
      stateRelDate3: 1,
      ucPending3: 1,
      centralShare: 1,
      stateShare: 1,
      centralRel1: 1,
      stateRel1: 1,
      expCentralShare1: 1,
      stateAmountRefund1: 1,
      centralRel2: 1,
      stateRel2: 1,
      expCentralShare2: 1,
      stateAmountRefund2: 1,
      centralRel3: 1,
      stateRel3: 1,
      expCentralShare3: 1,
      expTotal: 1,
      expStateTotal: 1,
      udiseCode: 1,
      stateReleaseTotal: 1,
      stateAmountRefund3: 1,
      droppedUnit: 1,
      typeString: 1,
      stateRelDate2New: 1,
      stateRelDate3New: 1,
      likelyNoBeneficiariesProposedFacility: 1,
      likelyNoEmploymentGeneratedFromProposed: 1,
      beneficiaryDetail: 1,
    });
    for (const c of unitCols) {
      await removeColumnIfExists("projectUnitDetails", c);
    }

    for (const c of ["districtCode", "stateCode"]) {
      await removeColumnIfExists("blocks", c);
    }
  },
};
