const db = require("../models");
const vouchers = db.vouchers;
const voucherApprovals = db.voucherApprovals;
const attachments = db.attachments;
const { parseYyyyMmDd } = require("../utils/date");
const { decryptStringWithPrivateKey } = require("../utils/crypto");
const { VOUCHER_STATUS, APPROVAL_LEVELS, ROLES } = require("../utils/voucherConstants");
const utils = require("../utils/generateUniqueId");

class VoucherService {

  /**
   * Validates a voucher amount against project financials and sharing ratio.
   * Returns an object with isValid flag, message (when invalid), numericAmount and project.
   */
  async validateVoucherAmountForProject(projectId, rawAmount) {
    const numericAmount =
      typeof rawAmount === "string" ? Number.parseFloat(rawAmount) : rawAmount;

    if (
      numericAmount === undefined ||
      numericAmount === null ||
      Number.isNaN(numericAmount)
    ) {
      return {
        isValid: false,
        message: "Amount is required and must be a valid number",
      };
    }

    if (numericAmount <= 0) {
      return {
        isValid: false,
        message: "Amount must be greater than 0",
      };
    }

    // Fetch project with financials + sharing ratio
    const project = await db.projects.findOne({
      where: { Id: projectId },
      include: [
        { model: db.projectFinancialDetails, as: "financialDetails" },
        { model: db.sharingRatios, as: "sharingRatio" },
      ],
    });

    if (!project?.projectUniqueId) {
      return {
        isValid: false,
        message: "Project not found or has no unique ID",
      };
    }

    const finDetails = project.financialDetails || {};
    const centralSupport = Number(finDetails.centralSupport) || 0;
    const stateSupport = Number(finDetails.stateSupport) || 0;
    const totalCentralUcReceived = Number(finDetails.totalCentralUcReceived) || 0;
    const totalStateUcReceived = Number(finDetails.totalStateUcReceived) || 0;
    const totalBilledAmount = Number(finDetails.total_billed_amount) || 0;

    const centralRemainingFund =
      centralSupport - totalCentralUcReceived + totalBilledAmount;

    const stateRemainingFund =
      stateSupport - totalStateUcReceived + totalBilledAmount;

    const totalRemainingFund =
      (centralRemainingFund || 0) + (stateRemainingFund || 0);

    // Helper for Indian Currency Formatting with decimals
    const formatCurrency = (amount) => {
      const parts = Number(amount).toFixed(2).split(".");
      const whole = parts[0];
      const decimal = parts[1];

      let lastThree = whole.substring(whole.length - 3);
      const otherNumbers = whole.substring(0, whole.length - 3);
      if (otherNumbers !== "") {
        lastThree = "," + lastThree;
      }
      const formattedWhole = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + lastThree;
      return `${formattedWhole}.${decimal}`;
    };

    // Validation 1: Total Remaining Fund
    if (numericAmount > totalRemainingFund) {
      return {
        isValid: false,
        message: `Amount exceeds Total remaining funds. Maximum allowed is ₹${formatCurrency(
          totalRemainingFund
        )}. You cannot proceed.`,
      };
    }

    // Logic for Sharing Ratio from centralSupport and stateSupport
    const totalSupport = centralSupport + stateSupport;

    if (totalSupport > 0) {
      const centralRatio = centralSupport / totalSupport;
      const inputCentralPortion = numericAmount * centralRatio;

      // Validation 2: Central Remaining Fund
      if (inputCentralPortion > centralRemainingFund) {
        return {
          isValid: false,
          message: `Amount exceeds central support. Maximum allowed is ₹${formatCurrency(
            centralRemainingFund
          )}. You cannot proceed.`,
        };
      }
    }

    return {
      isValid: true,
      numericAmount,
      project,
    };
  }

  /**
   * Validates if a milestone exists and belongs to the given project.
   */
  async validateMilestone(projectId, milestoneId) {
    const milestone = await db.projectMilestones.findOne({
      where: { Id: milestoneId, projectId }
    });

    if (!milestone) {
      return {
        isValid: false,
        message: "Invalid Milestone selected for this project."
      };
    }

    return { isValid: true, milestone };
  }

  // ─── Internal helpers ───────────────────────────────────────────────────────

  /**
   * Resolves the first active approval level for a given creator role.
   * State creators go straight to L3; District to L2; all others (IA) to L1.
   */
  _firstActiveLevel(creatorRole) {
    const isState    = ROLES.STATE.includes(creatorRole);
    const isDistrict = ROLES.DISTRICT.includes(creatorRole);
    if (isState) return APPROVAL_LEVELS.L3;
    if (isDistrict) return APPROVAL_LEVELS.L2;
    return APPROVAL_LEVELS.L1;
  }

  /**
   * Writes a row to ifmsAuditLogs inside an existing transaction (optional).
   */
  async _logAudit({ entityType, entityId, action, actorId, beforeState, afterState }, t) {
    try {
      await db.ifmsAuditLogs.create(
        { entityType, entityId, action, actorId, beforeState, afterState },
        t ? { transaction: t } : {}
      );
    } catch (err) {
      // Audit failure must never break the main flow
      console.error("ifmsAuditLogs write failed:", err.message);
    }
  }

  async _decryptField(obj, field) {
    if (!obj?.[field]) return;
    try {
      obj[field] = await decryptStringWithPrivateKey(String(obj[field]), process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY);
    } catch { /* decryption failure — return value as-is */ }
  }

  async _decryptApproval(approval) {
    await this._decryptField(approval?.approver, 'name');
    await this._decryptField(approval?.approver, 'phoneNumber');
    await this._decryptField(approval?.querier, 'name');
  }

  async _decryptQueryLog(log) {
    await this._decryptField(log?.querier, 'name');
    await this._decryptField(log?.querier, 'phoneNumber');
    if (Array.isArray(log?.messages)) {
      for (const msg of log.messages) {
        await this._decryptField(msg?.sender, 'name');
        await this._decryptField(msg?.sender, 'phoneNumber');
      }
    }
  }

  async _decryptVoucherRow(rowJson) {
    await this._decryptField(rowJson.creator, 'name');
    if (Array.isArray(rowJson.approvals)) {
      await Promise.all(rowJson.approvals.map(a => this._decryptApproval(a)));
    }
    if (Array.isArray(rowJson.queryLogs)) {
      await Promise.all(rowJson.queryLogs.map(l => this._decryptQueryLog(l)));
    }
    rowJson.hasActiveQuery = Array.isArray(rowJson.queryLogs) && rowJson.queryLogs.some(l => l.status === "Raised" || l.status === "Responded");
    return rowJson;
  }


  // ────────────────────────────────────────────────────────────────────────────

  /**
   * Creates a new voucher in DRAFT state and initialises approval steps
   * (all Waiting until submitVoucher is called).
   * @param {Object} data - Voucher data
   * @returns {Promise<vouchers>}
   */
  async createVoucher(data) {
    const {
      voucherNumber, projectId, milestoneId, expenseType, amount, description,
      createdBy, voucherDate, attachment, creatorRole, pfmsId,
      billNumber, invoiceDate, contractorId,
      deductions,
    } = data;

    return await db.sequelize.transaction(async (t) => {

      const isStateCreator    = ROLES.STATE.includes(creatorRole);
      const isDistrictCreator = ROLES.DISTRICT.includes(creatorRole);

      const newVoucher = await vouchers.create({
        voucherNumber,
        projectId,
        milestoneId: milestoneId || null,
        expenseType,
        amount,
        description,
        createdBy,
        voucherDate: voucherDate || new Date(),
        status: VOUCHER_STATUS.DRAFT,
        currentStage: VOUCHER_STATUS.DRAFT,
        pfmsId,
        billNumber: billNumber || null,
        invoiceDate: invoiceDate || null,
        contractorId: contractorId || null,
        netPayment: null,
        isActive: true
      }, { transaction: t });

      // All steps start as Waiting — activated when the voucher is submitted
      let approvalSteps = [];
      if (isStateCreator) {
        approvalSteps = [
          { level: APPROVAL_LEVELS.L1, status: VOUCHER_STATUS.NA,      remarks: 'Not applicable: created by State',    voucherId: newVoucher.Id },
          { level: APPROVAL_LEVELS.L2, status: VOUCHER_STATUS.NA,      remarks: 'Not applicable: created by State',    voucherId: newVoucher.Id },
          { level: APPROVAL_LEVELS.L3, status: VOUCHER_STATUS.WAITING, remarks: 'Awaiting submission',                  voucherId: newVoucher.Id },
        ];
      } else if (isDistrictCreator) {
        approvalSteps = [
          { level: APPROVAL_LEVELS.L1, status: VOUCHER_STATUS.NA,      remarks: 'Not applicable: created by District', voucherId: newVoucher.Id },
          { level: APPROVAL_LEVELS.L2, status: VOUCHER_STATUS.WAITING, remarks: 'Awaiting submission',                  voucherId: newVoucher.Id },
          { level: APPROVAL_LEVELS.L3, status: VOUCHER_STATUS.WAITING, remarks: 'Awaiting previous approval',           voucherId: newVoucher.Id },
        ];
      } else {
        approvalSteps = [
          { level: APPROVAL_LEVELS.L1, status: VOUCHER_STATUS.WAITING, remarks: 'Awaiting submission',        voucherId: newVoucher.Id },
          { level: APPROVAL_LEVELS.L2, status: VOUCHER_STATUS.WAITING, remarks: 'Awaiting previous approval', voucherId: newVoucher.Id },
          { level: APPROVAL_LEVELS.L3, status: VOUCHER_STATUS.WAITING, remarks: 'Awaiting previous approval', voucherId: newVoucher.Id },
        ];
      }

      // Insert approval steps linked to the voucher
      await voucherApprovals.bulkCreate(approvalSteps, { transaction: t });

      // Handle deductions: compute and bulk insert
      let totalDeductions = 0;
      if (Array.isArray(deductions) && deductions.length > 0) {
        // Fetch deduction masters to get rates and types
        const headIds = deductions.map(d => d.headDeductionId);
        const masters = await db.headDeductions.findAll({
          where: { Id: headIds },
          transaction: t
        });
        const masterMap = new Map(masters.map(m => [m.Id, m]));

        const deductionRows = deductions.map((d) => {
          const master = masterMap.get(d.headDeductionId);
          let finalAmount = (d.deductionAmount) || 0;
          
          // Auto-calculate if amount is 0/null and master has a percentage rate
          if (finalAmount === 0 && master?.type === 'PERCENTAGE' && master?.rate) {
            finalAmount = (Number.parseFloat(amount) * Number.parseFloat(master.rate)) / 100;
          }

          return {
            voucherId: newVoucher.Id,
            headDeductionId: d.headDeductionId,
            deductionAmount: finalAmount,
          };
        });

        await db.voucherDeductions.bulkCreate(deductionRows, { transaction: t });
        totalDeductions = deductionRows.reduce((sum, d) => sum + d.deductionAmount, 0);
      }

      // Update netPayment = gross amount - total deductions
      const netPayment = Number.parseFloat(amount) - totalDeductions;
      await newVoucher.update({ netPayment }, { transaction: t });

      // If an attachment was provided, store it in the attachments table
      if (attachment?.path) {
        await attachments.create({
          entityId: newVoucher.Id,
          entityType: 'VOUCHER',
          attachmentType: attachment.attachmentType || null,
          name: attachment.name || null,
          path: attachment.path,
          createdBy,
        }, { transaction: t });
      }

      await this._logAudit({
        entityType: 'VOUCHER', entityId: newVoucher.Id,
        action: 'VOUCHER_DRAFTED', actorId: createdBy,
        beforeState: null,
        afterState: { status: VOUCHER_STATUS.DRAFT, currentStage: VOUCHER_STATUS.DRAFT, amount, projectId, milestoneId },
      }, t);

      return newVoucher;
    });
  }

  /**
   * Submits multiple Draft vouchers in one call.
   * Vouchers that are not in Draft state are skipped (not failed).
   *
   * @param {string[]} voucherIds
   * @param {string}   actorId - userId from token
   * @returns {Promise<{ submitted: string[], skipped: { id, reason }[], failed: { id, reason }[] }>}
   */
  async bulkSubmitVouchers(voucherIds, actorId) {
    if (!Array.isArray(voucherIds) || voucherIds.length === 0) {
      throw new Error("voucherIds must be a non-empty array");
    }

    const submitted = [];
    const skipped   = [];
    const failed    = [];

    for (const id of voucherIds) {
      try {
        const voucher = await vouchers.findByPk(id, {
          include: [{ model: db.users, as: "creator", include: [{ model: db.roles, as: "role" }] }],
        });

        if (!voucher) {
          skipped.push({ id, reason: "Voucher not found" });
          continue;
        }

        if (voucher.status !== VOUCHER_STATUS.DRAFT) {
          skipped.push({ id, reason: `Already in '${voucher.status}' — only Draft vouchers can be submitted` });
          continue;
        }

        const creatorRole = voucher.creator?.role?.label || voucher.creator?.role?.name || "";
        const firstLevel  = this._firstActiveLevel(creatorRole);

        await db.sequelize.transaction(async (t) => {
          await voucher.update(
            { status: VOUCHER_STATUS.SUBMITTED, currentStage: firstLevel },
            { transaction: t }
          );
          await voucherApprovals.update(
            { status: VOUCHER_STATUS.PENDING, remarks: "Awaiting action" },
            { where: { voucherId: id, level: firstLevel }, transaction: t }
          );
          await this._logAudit({
            entityType: "VOUCHER", entityId: id,
            action: "VOUCHER_SUBMITTED", actorId,
            beforeState: { status: VOUCHER_STATUS.DRAFT, currentStage: VOUCHER_STATUS.DRAFT },
            afterState:  { status: VOUCHER_STATUS.SUBMITTED, currentStage: firstLevel },
          }, t);
        });

        submitted.push({ id, voucherNumber: voucher.voucherNumber, currentStage: firstLevel });
      } catch (err) {
        failed.push({ id, reason: err.message });
      }
    }

    return { submitted, skipped, failed };
  }

  /**
   * Transitions a voucher from Draft → Submitted and activates the first
   * approval step based on the creator's role.
   *
   * @param {string} voucherId
   * @param {string} actorId - userId from token
   * @returns {Promise<vouchers>}
   */
  async submitVoucher(voucherId, actorId) {
    const voucher = await vouchers.findByPk(voucherId, {
      include: [{ model: db.users, as: 'creator', include: [{ model: db.roles, as: 'role' }] }],
    });

    if (!voucher) throw new Error('Voucher not found');
    if (voucher.status !== VOUCHER_STATUS.DRAFT) {
      throw new Error(`Voucher cannot be submitted — current status is '${voucher.status}'. Only Draft vouchers can be submitted.`);
    }

    const creatorRole = voucher.creator?.role?.label || voucher.creator?.role?.name || '';
    const firstLevel  = this._firstActiveLevel(creatorRole);

    return await db.sequelize.transaction(async (t) => {
      const before = { status: voucher.status, currentStage: voucher.currentStage };

      await voucher.update(
        { status: VOUCHER_STATUS.SUBMITTED, currentStage: firstLevel },
        { transaction: t }
      );

      // Activate the first applicable approval step
      await voucherApprovals.update(
        { status: VOUCHER_STATUS.PENDING, remarks: 'Awaiting action' },
        { where: { voucherId, level: firstLevel }, transaction: t }
      );

      await this._logAudit({
        entityType: 'VOUCHER', entityId: voucherId,
        action: 'VOUCHER_SUBMITTED', actorId,
        beforeState: before,
        afterState: { status: VOUCHER_STATUS.SUBMITTED, currentStage: firstLevel },
      }, t);

      return voucher;
    });
  }

  /**
   * Responds to a Query Raised by Ministry on a specific approval level.
   * Moves the approval step back to Pending and updates voucher status to Submitted.
   *
   * @param {string} voucherId
   * @param {string} level       - Approval level where query was raised (e.g. 'L3')
   * @param {string} response    - Text response from IA/State
   * @param {string} actorId     - userId from token
   * @returns {Promise<voucherApprovals>}
   */
  async respondToQuery(voucherId, level, response, actorId) {
    if (!response?.trim()) {
      throw new Error('Response text is required');
    }

    const approvalStep = await voucherApprovals.findOne({ where: { voucherId, level } });
    if (!approvalStep) throw new Error('Approval step not found');

    const voucher = await vouchers.findByPk(voucherId);
    if (!voucher) throw new Error('Voucher not found');

    // Check if there is an active query log (status Raised or Responded)
    const activeQueryLog = await db.voucherQueryLogs.findOne({
      where: {
        voucherId,
        level,
        status: { [db.Sequelize.Op.in]: ["Raised", "Responded"] }
      }
    });

    if (!activeQueryLog) {
      throw new Error("No active query found for this voucher and level.");
    }

    // Determine actor user and role
    const actorUser = await db.users.findOne({
      where: { Id: actorId },
      include: [{ model: db.roles, as: 'role' }]
    });
    if (!actorUser) throw new Error("Actor user not found");
    const senderRole = actorUser?.role?.label || actorUser?.role?.name || "Responder";

    // Determine if the actor is the creator/IA
    const isCreator = (actorId === voucher.createdBy) || (ROLES.IA && ROLES.IA.includes(senderRole));

    return await db.sequelize.transaction(async (t) => {
      const before = { approvalStatus: approvalStep.status, voucherStatus: voucher.status };
      const queryUniqueId = activeQueryLog.queryUniqueId;

      // 1. Create a query message in the chat thread
      await db.voucherQueryMessages.create({
        queryUniqueId,
        voucherId,
        senderId: actorId,
        senderRole,
        message: response.trim(),
      }, { transaction: t });

      if (isCreator) {
        // Creator is replying/responding to the query
        await approvalStep.update({
          status: VOUCHER_STATUS.PENDING,
          queryResponse: response.trim(),
          queryRespondedAt: new Date(),
          remarks: 'Query responded — awaiting Ministry review',
          approvedBy: null,
          queryUniqueId,
        }, { transaction: t });

        await activeQueryLog.update({
          queryResponse: response.trim(),
          queryRespondedAt: new Date(),
          status: "Responded",
        }, { transaction: t });

        await voucher.update(
          { status: VOUCHER_STATUS.SUBMITTED, currentStage: level },
          { transaction: t }
        );

        await this._logAudit({
          entityType: 'APPROVAL', entityId: approvalStep.Id,
          action: 'QUERY_RESPONDED', actorId,
          beforeState: before,
          afterState: { approvalStatus: VOUCHER_STATUS.PENDING, voucherStatus: VOUCHER_STATUS.SUBMITTED, level, queryResponse: response.trim() },
        }, t);
      } else {
        // Reviewer/Approver is replying/asking a follow-up
        await approvalStep.update({
          status: VOUCHER_STATUS.QUERY_RAISED,
          remarks: response.trim(),
          queryRaisedAt: new Date(),
          queryResponse: null,
          queryRespondedAt: null,
          queryUniqueId,
        }, { transaction: t });

        await activeQueryLog.update({
          queryText: response.trim(),
          queryRaisedAt: new Date(),
          queryResponse: null,
          queryRespondedAt: null,
          status: "Raised",
        }, { transaction: t });

        await voucher.update(
          { status: VOUCHER_STATUS.QUERY_RAISED, currentStage: level },
          { transaction: t }
        );

        await this._logAudit({
          entityType: 'APPROVAL', entityId: approvalStep.Id,
          action: 'APPROVAL_QUERY_RAISED', actorId,
          beforeState: before,
          afterState: { approvalStatus: VOUCHER_STATUS.QUERY_RAISED, voucherStatus: VOUCHER_STATUS.QUERY_RAISED, level, remarks: response.trim() },
        }, t);
      }

      return approvalStep;
    });
  }

  _buildMainWhere({ status, projectId, search, userId, userRole }) {
    const where = {};
    const andConditions = [];

    if (status) {
      if (status === VOUCHER_STATUS.SUBMITTED || status === VOUCHER_STATUS.PENDING) {
        where.status = { [db.Sequelize.Op.in]: [VOUCHER_STATUS.SUBMITTED, VOUCHER_STATUS.PENDING, VOUCHER_STATUS.APPROVED] };
      } else if (status === VOUCHER_STATUS.QUERY_RAISED) {
        where.status = { [db.Sequelize.Op.in]: [VOUCHER_STATUS.QUERY_RAISED, VOUCHER_STATUS.SUBMITTED, VOUCHER_STATUS.PENDING] };
      } else {
        where.status = status;
      }
    }

    if (projectId) where.projectId = projectId;
    if (search) where.voucherNumber = { [db.Sequelize.Op.like]: `%${search}%` };

    if (userId) {
      if (status === VOUCHER_STATUS.DRAFT) {
        where.createdBy = userId;
      } else if (!status) {
        andConditions.push({
          [db.Sequelize.Op.or]: [
            { status: { [db.Sequelize.Op.ne]: VOUCHER_STATUS.DRAFT } },
            { status: VOUCHER_STATUS.DRAFT, createdBy: userId },
          ],
        });
      }
      if (ROLES.IA.includes(userRole)) {
        where.createdBy = userId;
      }
    }

    if (andConditions.length > 0) {
      where[db.Sequelize.Op.and] = andConditions;
    }
    return where;
  }

  _buildCountsWhere({ projectId, search, userId, userRole }) {
    const countsWhere = {};
    const countsAndConditions = [];

    if (projectId) countsWhere.projectId = projectId;
    if (search) countsWhere.voucherNumber = { [db.Sequelize.Op.like]: `%${search}%` };

    if (userId) {
      if (ROLES.IA.includes(userRole)) {
        countsWhere.createdBy = userId;
      } else {
        countsAndConditions.push({
          [db.Sequelize.Op.or]: [
            { status: { [db.Sequelize.Op.ne]: VOUCHER_STATUS.DRAFT } },
            { status: VOUCHER_STATUS.DRAFT, createdBy: userId },
          ],
        });
      }
    }

    if (countsAndConditions.length > 0) {
      countsWhere[db.Sequelize.Op.and] = countsAndConditions;
    }
    return countsWhere;
  }

  /**
   * Retrieves all vouchers with their approval history.
   * @returns {Promise<Array<vouchers>>} List of vouchers
   */
  async getAllVouchers(query) {
    const { page = 1, limit = 10, search, status, projectId, userId, userRole } = query;
    const offset = (page - 1) * limit;

    const where = this._buildMainWhere({ status, projectId, search, userId, userRole });

    const { count, rows } = await vouchers.findAndCountAll({
      where,
      include: [
        {
          model: voucherApprovals,
          as: 'approvals',
          separate: true,
          include: [{
            model: db.users,
            as: 'approver',
            attributes: ['name', 'phoneNumber']
          }]
        },
        {
          model: db.projects,
          as: 'project',
          attributes: ['Id', 'projectName', 'districtId', 'stateId', 'yearApproval'],
          include: [
            {
              model: db.districts,
              as: 'district',
              attributes: ['Id', 'name'],
              include: [{ model: db.states, as: 'state', attributes: ['Id', 'name'] }]
            },
            { model: db.financialYears, as: 'approvalFinancialYear', attributes: ['Id', 'value'] },
            { model: db.projectFinancialDetails, as: 'financialDetails' },
            {
              model: db.projectUnitDetails,
              as: 'unitDetails',
              attributes: ['Id', 'projectId', 'blockId'],
              include: [{ model: db.blocks, as: 'block', attributes: ['Id', 'name'] }],
              limit: 1,
              separate: true
            }
          ]
        },
        {
          model: db.users,
          as: 'creator',
          attributes: ['name']
        },
        {
          model: attachments,
          as: 'attachments',
          separate: true
        },
        {
          model: db.voucherQueryLogs,
          as: 'queryLogs',
          where: status === VOUCHER_STATUS.QUERY_RAISED ? {
            status: { [db.Sequelize.Op.in]: ["Raised", "Responded"] }
          } : undefined,
          required: status === VOUCHER_STATUS.QUERY_RAISED,
          separate: status !== VOUCHER_STATUS.QUERY_RAISED,
          attributes: ['Id', 'status', 'level']
        }

      ],
      order: [['createdAt', 'DESC']],
      limit: Number.parseInt(limit),
      offset: Number.parseInt(offset)
    });

    const decryptedRows = await Promise.all(
      rows.map((row) => this._decryptVoucherRow(row.toJSON()))
    );

    const countsWhere = this._buildCountsWhere({ projectId, search, userId, userRole });

    let myLevel = null;
    if (userRole) {
      const isState = ROLES.STATE.includes(userRole);
      const isDistrict = ROLES.DISTRICT.includes(userRole);
      const isMinistry = ROLES.MINISTRY.includes(userRole);
      if (isState) myLevel = APPROVAL_LEVELS.L2;
      else if (isDistrict) myLevel = APPROVAL_LEVELS.L1;
      else if (isMinistry) myLevel = APPROVAL_LEVELS.L3;
    }

    // 1. Drafts Count
    const draftsCount = await vouchers.count({
      where: { ...countsWhere, status: VOUCHER_STATUS.DRAFT },
      include: [
        {
          model: db.projects,
          as: 'project',
          attributes: []
        }
      ]
    });

    // 2. Queries Count
    const queriesCount = await vouchers.count({
      where: countsWhere,
      include: [
        {
          model: db.projects,
          as: 'project',
          attributes: []
        },
        {
          model: db.voucherQueryLogs,
          as: 'queryLogs',
          where: {
            status: { [db.Sequelize.Op.in]: ["Raised", "Responded"] }
          },
          attributes: []
        }
      ],
      distinct: true,
      col: 'Id'
    });


    // 3. Requested for Approval Count
    let requestedCount = 0;
    if (myLevel) {
      requestedCount = await vouchers.count({
        where: countsWhere,
        include: [
          {
            model: db.projects,
            as: 'project',
            attributes: []
          },
          {
            model: voucherApprovals,
            as: 'approvals',
            where: {
              level: myLevel,
              status: { [db.Sequelize.Op.in]: [VOUCHER_STATUS.PENDING, VOUCHER_STATUS.APPROVED] }
            },
            attributes: []
          }
        ],
        distinct: true,
        col: 'Id'
      });
    }

    // 4. Submitted Count
    let submittedCount = 0;
    if (myLevel) {
      submittedCount = await vouchers.count({
        where: {
          ...countsWhere,
          status: { [db.Sequelize.Op.in]: [VOUCHER_STATUS.SUBMITTED, VOUCHER_STATUS.PENDING] },
          currentStage: { [db.Sequelize.Op.ne]: myLevel }
        },
        include: [
          {
            model: db.projects,
            as: 'project',
            attributes: []
          },
          {
            model: voucherApprovals,
            as: 'approvals',
            where: {
              level: myLevel,
              status: { [db.Sequelize.Op.ne]: VOUCHER_STATUS.APPROVED }
            },
            attributes: []
          }
        ],
        distinct: true,
        col: 'Id'
      });
    } else {
      submittedCount = await vouchers.count({
        where: {
          ...countsWhere,
          status: { [db.Sequelize.Op.in]: [VOUCHER_STATUS.SUBMITTED, VOUCHER_STATUS.PENDING] }
        },
        include: [
          {
            model: db.projects,
            as: 'project',
            attributes: []
          }
        ],
        distinct: true,
        col: 'Id'
      });
    }

    return {
      data: decryptedRows,
      total: count,
      page: Number.parseInt(page),
      counts: {
        draftsCount,
        queriesCount,
        requestedCount,
        submittedCount
      }
    };
  }

  /**
   * Retrieves all vouchers for download without pagination.
   * @param {Object} query - Filter options
   * @returns {Promise<Array<vouchers>>} List of all matching vouchers
   */
  async getVouchersForDownload(query) {
    const { search, status, projectId } = query;

    const where = {};
    if (status) where.status = status;
    if (projectId) where.projectId = projectId;
    if (search) where.voucherNumber = { [db.Sequelize.Op.like]: `%${search}%` };

    const rows = await vouchers.findAll({
      where,
      include: [
        {
          model: voucherApprovals,
          as: 'approvals',
          include: [{
            model: db.users,
            as: 'approver',
            attributes: ['name', 'phoneNumber']
          }]
        },
        {
          model: db.projects,
          as: 'project',
          attributes: ['Id', 'projectName'],
          include: [
            {
              model: db.districts,
              as: 'district',
              attributes: ['Id', 'name'],
              include: [{ model: db.states, as: 'state', attributes: ['Id', 'name'] }]
            },
            { model: db.financialYears, as: 'approvalFinancialYear', attributes: ['Id', 'value'] },
            { model: db.projectFinancialDetails, as: 'financialDetails' },
            {
              model: db.projectUnitDetails,
              as: 'unitDetails',
              attributes: ['Id', 'projectId', 'blockId'],
              include: [{ model: db.blocks, as: 'block', attributes: ['Id', 'name'] }],
              limit: 1,
              separate: true
            }
          ]
        },
        {
          model: db.users,
          as: 'creator',
          attributes: ['name']
        },
        {
          model: attachments,
          as: 'attachments'
        }
      ],
      order: [['createdAt', 'DESC']]
    });

    return Promise.all(rows.map((row) => this._decryptVoucherRow(row.toJSON())));
  }

  /**
   * Retrieves a single voucher by ID.
   * @param {string} id - Voucher ID
   * @returns {Promise<vouchers>} The voucher details
   */
  async getVoucherById(id) {
    const voucher = await vouchers.findByPk(id, {
      include: [
        {
          model: voucherApprovals,
          as: 'approvals',
          include: [
            {
              model: db.users,
              as: 'approver',
              attributes: ['name', 'phoneNumber']
            },
            {
              model: db.users,
              as: 'querier',
              attributes: ['name', 'phoneNumber']
            }
          ]
        },
        {
          model: db.projects,
          as: 'project',
          attributes: ['Id', 'projectName'],
          include: [
            {
              model: db.districts,
              as: 'district',
              attributes: ['Id', 'name'],
              include: [{ model: db.states, as: 'state', attributes: ['Id', 'name'] }]
            },
            { model: db.financialYears, as: 'approvalFinancialYear', attributes: ['Id', 'value'] },
            { model: db.projectFinancialDetails, as: 'financialDetails' },
            {
              model: db.projectUnitDetails,
              as: 'unitDetails',
              attributes: ['Id', 'projectId', 'blockId'],
              include: [{ model: db.blocks, as: 'block', attributes: ['Id', 'name'] }],
              limit: 1,
              separate: true
            }
          ]
        },
        {
          model: db.users,
          as: 'creator',
          attributes: ['name']
        },
        {
          model: attachments,
          as: 'attachments'
        },
        {
          model: db.voucherQueryLogs,
          as: 'queryLogs',
          separate: true,
          include: [
            {
              model: db.users,
              as: 'querier',
              attributes: ['name', 'phoneNumber']
            },
            {
              model: db.voucherQueryMessages,
              as: 'messages',
              include: [{ model: db.users, as: 'sender', attributes: ['name', 'phoneNumber'] }]
            }
          ],
          order: [['createdAt', 'DESC']]
        }
      ]
    });

    if (!voucher) {
      throw new Error('Voucher not found');
    }

    return this._decryptVoucherRow(voucher.toJSON());
  }

  /**
   * Processes an approval action for a specific voucher and level.
   * Handles status transitions (e.g., L1 Approved -> L2 Pending).
   *
   * @param {string} voucherId - The ID of the voucher
   * @param {string} level - The approval level (e.g., 'L1')
   * @param {string} status - New status ('Approved' or 'Rejected')
   * @param {string} remarks - Comment provided by the approver
   * @param {string} approverId - ID of the approver (User ID)
   * @returns {Promise<voucherApprovals>} The updated approval step
   */
  async processApproval(voucherId, level, status, remarks, approverId) {
    const approvalStep = await voucherApprovals.findOne({ where: { voucherId, level } });
    if (!approvalStep) throw new Error('Approval step not found');

    const voucher = await vouchers.findByPk(voucherId);
    if (!voucher) throw new Error('Voucher not found');

    const before = { approvalStatus: approvalStep.status, voucherStatus: voucher.status, currentStage: voucher.currentStage };

    if (status === VOUCHER_STATUS.QUERY_RAISED) {
      await db.sequelize.transaction(async (t) => {
        let queryLog = await db.voucherQueryLogs.findOne({
          where: {
            voucherId,
            level,
            status: { [db.Sequelize.Op.in]: ["Raised", "Responded"] }
          },
          transaction: t
        });

        let queryUniqueId;
        if (queryLog) {
          queryUniqueId = queryLog.queryUniqueId;
          await queryLog.update({
            status: "Raised",
            queryText: remarks,
            queryRaisedAt: new Date(),
          }, { transaction: t });
        } else {
          queryUniqueId = `QRY-${utils.genrateUUI()}`;
          queryLog = await db.voucherQueryLogs.create({
            queryUniqueId,
            voucherId,
            level,
            queriedBy: approverId,
            queryText: remarks,
            queryRaisedAt: new Date(),
            status: "Raised",
          }, { transaction: t });
        }

        const approverUser = await db.users.findOne({
          where: { Id: approverId },
          include: [{ model: db.roles, as: 'role' }],
          transaction: t
        });
        const senderRole = approverUser?.role?.label || approverUser?.role?.name || "Approver";

        await db.voucherQueryMessages.create({
          queryUniqueId,
          voucherId,
          senderId: approverId,
          senderRole,
          message: remarks,
        }, { transaction: t });

        await approvalStep.update({
          status: VOUCHER_STATUS.QUERY_RAISED,
          remarks,
          approvedBy: approverId,
          queryRaisedAt: new Date(),
          queriedBy: approverId,
          queryResponse: null,
          queryRespondedAt: null,
          queryUniqueId,
        }, { transaction: t });

        await vouchers.update(
          { status: VOUCHER_STATUS.QUERY_RAISED, currentStage: level },
          { where: { Id: voucherId }, transaction: t }
        );

        await this._logAudit({
          entityType: 'APPROVAL', entityId: approvalStep.Id,
          action: 'APPROVAL_QUERY_RAISED', actorId: approverId,
          beforeState: before,
          afterState: { approvalStatus: VOUCHER_STATUS.QUERY_RAISED, voucherStatus: VOUCHER_STATUS.QUERY_RAISED, level, remarks },
        }, t);
      });
    } else {
      await approvalStep.update({
        status,
        remarks,
        approvedBy: approverId,
        actionDate: new Date(),
      });

      if (status === VOUCHER_STATUS.APPROVED) {
        await this._handleApprovalTransition(voucherId, level);
        await db.voucherQueryLogs.update(
          { status: "Closed" },
          { where: { voucherId, status: { [db.Sequelize.Op.in]: ["Raised", "Responded"] } } }
        );
        await this._logAudit({
          entityType: 'APPROVAL', entityId: approvalStep.Id,
          action: `APPROVAL_APPROVED_${level}`, actorId: approverId,
          beforeState: before,
          afterState: { approvalStatus: VOUCHER_STATUS.APPROVED, level, remarks },
        });
      } else if (status === VOUCHER_STATUS.REJECTED) {
        await vouchers.update({ status: VOUCHER_STATUS.REJECTED, currentStage: VOUCHER_STATUS.REJECTED }, { where: { Id: voucherId } });
        await db.voucherQueryLogs.update(
          { status: "Closed" },
          { where: { voucherId, status: { [db.Sequelize.Op.in]: ["Raised", "Responded"] } } }
        );
        await voucherApprovals.update(
          { status: VOUCHER_STATUS.REJECTED, remarks: `Process terminated due to rejection at ${level}` },
          { where: { voucherId, status: [VOUCHER_STATUS.PENDING, VOUCHER_STATUS.WAITING] } }
        );
        await this._logAudit({
          entityType: 'APPROVAL', entityId: approvalStep.Id,
          action: `APPROVAL_REJECTED_${level}`, actorId: approverId,
          beforeState: before,
          afterState: { approvalStatus: VOUCHER_STATUS.REJECTED, voucherStatus: VOUCHER_STATUS.REJECTED, level, remarks },
        });
      }
    }

    return approvalStep;
  }

  /**
   * Internal method to handle logic when a step is approved.
   * Moves the next step from 'Waiting' to 'Pending'.
   */
  async _handleApprovalTransition(voucherId, currentLevel) {
    const nextLevels = {
      [APPROVAL_LEVELS.L1]: APPROVAL_LEVELS.L2,
      [APPROVAL_LEVELS.L2]: APPROVAL_LEVELS.L3,
    };

    const nextLevel = nextLevels[currentLevel];

    if (nextLevel) {
      await voucherApprovals.update(
        { status: VOUCHER_STATUS.PENDING },
        { where: { voucherId, level: nextLevel } }
      );
      await vouchers.update({ currentStage: nextLevel }, { where: { Id: voucherId } });
    } else if (currentLevel === APPROVAL_LEVELS.L3) {
      await vouchers.update({ status: VOUCHER_STATUS.APPROVED, currentStage: VOUCHER_STATUS.COMPLETED }, { where: { Id: voucherId } });
    }
  }

  async editVoucher(id, voucherData, userId) {
    const { attachment, ...otherData } = voucherData;

    return await db.sequelize.transaction(async (t) => {
      const voucher = await vouchers.findByPk(id, { transaction: t });
      if (!voucher) {
        throw new Error("Voucher not found");
      }

      // Fetch user role to check if it's State
      const user = await db.users.findOne({
        where: { Id: userId },
        include: [{ model: db.roles, as: 'role' }],
        transaction: t
      });
      const userRole = user?.role?.label || user?.role?.name || "";
      const isStateCreator = ROLES.STATE.includes(userRole);
      const isDistrictCreator = ROLES.DISTRICT.includes(userRole);

      // Separate deductions from other data
      const { deductions, ...voucherFields } = otherData;

      // Handle deductions: delete and re-insert if provided
      let netPayment = voucher.netPayment;
      if (Array.isArray(deductions)) {
        await db.voucherDeductions.destroy({ where: { voucherId: id }, transaction: t });
        let totalDeductions = 0;
        if (deductions.length > 0) {
          // Fetch deduction masters to get rates and types
          const headIds = deductions.map(d => d.headDeductionId);
          const masters = await db.headDeductions.findAll({
            where: { Id: headIds },
            transaction: t
          });
          const masterMap = new Map(masters.map(m => [m.Id, m]));

          const grossAmount = Number.parseFloat(voucherFields.amount ?? voucher.amount) || 0;

          const deductionRows = deductions.map((d) => {
            const master = masterMap.get(d.headDeductionId);
            let finalAmount = Number.parseFloat(d.deductionAmount) || 0;

            if (finalAmount === 0 && master?.type === 'PERCENTAGE' && master?.rate) {
              finalAmount = (grossAmount * Number.parseFloat(master.rate)) / 100;
            }

            return {
              voucherId: id,
              headDeductionId: d.headDeductionId,
              deductionAmount: finalAmount,
            };
          });

          await db.voucherDeductions.bulkCreate(deductionRows, { transaction: t });
          totalDeductions = deductionRows.reduce((sum, d) => sum + d.deductionAmount, 0);
        }
        const currentGross = Number.parseFloat(voucherFields.amount ?? voucher.amount) || 0;
        netPayment = currentGross - totalDeductions;
      }

      // Edited vouchers revert to Draft — must be re-submitted
      await voucher.update({
        ...voucherFields,
        netPayment,
        updatedBy: userId,
        status: VOUCHER_STATUS.DRAFT,
        currentStage: VOUCHER_STATUS.DRAFT,
        isActive: true
      }, { transaction: t });

      // Mark any active ("Raised") query logs as "Cancelled" because voucher is being edited
      await db.voucherQueryLogs.update(
        { status: "Cancelled" },
        { where: { voucherId: id, status: "Raised" }, transaction: t }
      );

      // Reset all non-NA approval steps to Waiting — voucher must be re-submitted
      let l1Remark = null;
      if (isStateCreator) l1Remark = 'Not applicable: created by State';
      else if (isDistrictCreator) l1Remark = 'Not applicable: created by District';
      const naRemarks = {
        [APPROVAL_LEVELS.L1]: l1Remark,
        [APPROVAL_LEVELS.L2]: isStateCreator ? 'Not applicable: created by State' : null,
      };
      for (const level of [APPROVAL_LEVELS.L1, APPROVAL_LEVELS.L2, APPROVAL_LEVELS.L3]) {
        const isNA = naRemarks[level] != null;
        await voucherApprovals.update(
          {
            status:           isNA ? VOUCHER_STATUS.NA      : VOUCHER_STATUS.WAITING,
            remarks:          isNA ? naRemarks[level] : 'Awaiting re-submission after edit',
            approvedBy:       null,
            actionDate:       null,
            queryRaisedAt:    null,
            queriedBy:        null,
            queryResponse:    null,
            queryRespondedAt: null,
            queryUniqueId:    null,
          },
          { where: { voucherId: id, level }, transaction: t }
        );
      }

      await this._logAudit({
        entityType: 'VOUCHER', entityId: id,
        action: 'VOUCHER_EDITED', actorId: userId,
        beforeState: { status: voucher.status, currentStage: voucher.currentStage },
        afterState:  { status: VOUCHER_STATUS.DRAFT, currentStage: VOUCHER_STATUS.DRAFT },
      }, t);

      // If a new attachment is provided, replace the old one
      if (attachment) {
        // Remove existing attachments for this voucher
        await attachments.destroy({
          where: { entityId: id, entityType: 'VOUCHER' },
          transaction: t,
        });

        // Create a new attachment record
        await attachments.create({
          entityId: id,
          entityType: 'VOUCHER',
          attachmentType: attachment.attachmentType,
          name: attachment.name,
          path: attachment.path,
          createdBy: userId, // Set createdBy for the new attachment
        }, { transaction: t });
      }

      return voucher;
    });
  }

  /**
   * Soft deletes a voucher by setting isActive to false.
   * @param {string} id - Voucher ID
   * @param {string} userId - ID of the user performing the deletion
   * @returns {Promise<vouchers>} The updated voucher
   */
  async deleteVoucher(id, userId) {
    const voucher = await vouchers.findByPk(id);
    if (!voucher) {
      throw new Error("Voucher not found");
    }

    await voucher.update({
      isActive: false,
      updatedBy: userId,
    });

    return voucher;
  }

  async getSparshDashboardRecords(query = {}) {
    const {
      stateId,
      districtId,
      currentBillStatus,
      billDateFrom,
      billDateTo,
    } = query;

    const isExportExcel = String(query.exportExcel).toLowerCase() === "true";
    const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
    const size = Math.max(Number.parseInt(query.size, 10) || 10, 1);
    const offset = (page - 1) * size;
    const requestedStatus =
      ["Approved", "Rejected", "Pending", "Closed"].includes(currentBillStatus)
        ? currentBillStatus
        : null;
    const pfmsWhere = {};

    const fromDate = parseYyyyMmDd(billDateFrom);
    const toDate = parseYyyyMmDd(billDateTo);
    if (fromDate || toDate) {
      pfmsWhere.bill_date_pfms = {};
      if (fromDate) {
        pfmsWhere.bill_date_pfms[db.Sequelize.Op.gte] = fromDate;
      }
      if (toDate) {
        pfmsWhere.bill_date_pfms[db.Sequelize.Op.lte] = toDate;
      }
    }

    if (stateId) {
      const state = await db.states.findOne({
        where: { Id: stateId },
        attributes: ["name"],
      });

      if (!state?.name) {
        return {
          page,
          size,
          totalRecords: 0,
          totalPages: 0,
          data: [],
        };
      }

      pfmsWhere.stateName = { [db.Sequelize.Op.iLike]: state.name };
    }

    if (districtId) {
      const district = await db.districts.findOne({
        where: { Id: districtId },
        attributes: ["name"],
      });

      if (!district?.name) {
        return {
          page,
          size,
          totalRecords: 0,
          totalPages: 0,
          data: [],
        };
      }

      pfmsWhere.districtName = { [db.Sequelize.Op.iLike]: district.name };
    }

    if (requestedStatus) {
      const escapedRequestedStatus = db.sequelize.escape(requestedStatus);
      const computedStatusSql = `
        CASE
          WHEN "pfmsData"."billStatus" IS NOT NULL AND BTRIM("pfmsData"."billStatus") <> '' THEN "pfmsData"."billStatus"
          WHEN "summaryFile"."SanctionStatus" = 'Closed' THEN 'Closed'
          WHEN "pfmsData"."projectId" IS NOT NULL
            AND BTRIM("pfmsData"."projectId") <> ''
            AND "pfmsData"."net_amount" IS NOT NULL
            AND "project->financialDetails"."centralSupport" IS NOT NULL
            AND "project->financialDetails"."totalCentralUcReceived" IS NOT NULL
            AND "project->financialDetails"."total_billed_amount" IS NOT NULL
            AND (
              ("project->financialDetails"."centralSupport")
              - (("project->financialDetails"."totalCentralUcReceived") + "project->financialDetails"."total_billed_amount")
            ) >= "pfmsData"."net_amount"
          THEN 'Approved'
          ELSE 'Pending'
        END
      `;

      pfmsWhere[db.Sequelize.Op.and] = [
        ...(pfmsWhere[db.Sequelize.Op.and] || []),
        db.sequelize.literal(`${computedStatusSql} ILIKE ${escapedRequestedStatus}`),
      ];
    }

    const findOptions = {
      where: pfmsWhere,
      include: [
        {
          model: db.pfmsSummary,
          as: "summaryFile",
          required: false,
          attributes: ["SanctionStatus"],
        },
        {
          model: db.projects,
          as: "project",
          required: false,
          attributes: ["Id", "projectUniqueId", "projectName", "stateId", "districtId"],
          include: [
            {
              model: db.states,
              as: "state",
              required: false,
              attributes: ["Id", "name"],
            },
            {
              model: db.districts,
              as: "district",
              required: false,
              attributes: ["Id", "name"],
            },
            {
              model: db.projectFinancialDetails,
              as: "financialDetails",
              required: false,
              attributes: [
                "projectId",
                "totalProjectCost",
                "centralSupport",
                "stateSupport",
                "totalCentralUcReceived",
                "total_billed_amount",
                "centralShareApproved",
                "totalCostApproved",
                "maxEligibleAmt",
              ],
            },
          ],
        },
      ],
      order: [["createdAt", "DESC"]],
      distinct: true,
      col: "Id",
    };

    if (!isExportExcel) {
      findOptions.limit = size;
      findOptions.offset = offset;
    }

    const { count, rows } = await db.pfmsData.findAndCountAll(findOptions);

    const mappedRows = rows.map((row) => {
      const pfms = row.toJSON();
      const project = pfms.project || {};
      const financialDetails = project.financialDetails || {};
      const centralSupport = financialDetails.centralSupport;
      const totalProjectCost = financialDetails.totalProjectCost;
      const totalCentralUcReceived = financialDetails.totalCentralUcReceived;
      const totalBilledAmount = financialDetails.total_billed_amount;
      const netAmount = pfms.net_amount;

      let centralUcPercent = null;
      if (
        totalCentralUcReceived !== null &&
        totalCentralUcReceived !== undefined &&
        centralSupport !== null &&
        centralSupport !== undefined &&
        Number(centralSupport) !== 0
      ) {
        centralUcPercent =
          (Number(totalCentralUcReceived) * 100) / Number(centralSupport);
      }

      let totalExpenditure = null;
      if (totalCentralUcReceived != null || totalBilledAmount != null) {
        totalExpenditure =
          (Number(totalCentralUcReceived) || 0) + (Number(totalBilledAmount) || 0);
      }

      let utilization = null;
      if (
        totalExpenditure !== null &&
        totalExpenditure !== undefined &&
        centralSupport !== null &&
        centralSupport !== undefined &&
        Number(centralSupport) !== 0
      ) {
        utilization =
          (Number(totalExpenditure) * 100) / Number(centralSupport);
      }

      const hasProjectId =
        pfms.projectId !== null &&
        pfms.projectId !== undefined &&
        String(pfms.projectId).trim() !== "";
      const hasComputedMaxEligibleInputs =
        centralSupport !== null &&
        centralSupport !== undefined &&
        totalCentralUcReceived !== null &&
        totalCentralUcReceived !== undefined &&
        totalBilledAmount !== null &&
        totalBilledAmount !== undefined &&
        netAmount !== null &&
        netAmount !== undefined &&
        !Number.isNaN(Number(centralSupport)) &&
        !Number.isNaN(Number(totalCentralUcReceived)) &&
        !Number.isNaN(Number(totalBilledAmount)) &&
        !Number.isNaN(Number(netAmount));
      const computedMaxEligibleAmt = hasComputedMaxEligibleInputs
        ? (Number(centralSupport)) -
          ((Number(totalCentralUcReceived)) + Number(totalBilledAmount))
        : null;

      let mappedCurrentBillStatus = "Pending";
      const isClosedFromSummary = pfms.summaryFile?.SanctionStatus === "Closed";
      if (
        pfms.billStatus !== null &&
        pfms.billStatus !== undefined &&
        String(pfms.billStatus).trim() !== ""
      ) {
        mappedCurrentBillStatus = String(pfms.billStatus).trim();
      } else if (isClosedFromSummary) {
        mappedCurrentBillStatus = "Closed";
      } else if (
        hasProjectId &&
        computedMaxEligibleAmt !== null &&
        Number(netAmount) <= Number(computedMaxEligibleAmt)
      ) {
        mappedCurrentBillStatus = "Approved";
      }

      return {
        Id: pfms.Id,
        createdAt: pfms.createdAt,
        projectId: project.projectUniqueId || pfms.projectId || null,
        projectName: project.projectName || null,
        projectUniqueId: project.projectUniqueId || null,
        stateId: project.stateId || null,
        stateName: pfms.stateName || null,
        districtId: project.districtId || null,
        districtName: pfms.districtName || null,
        totalCostApproved: totalProjectCost ?? null,
        centralShareApproved: centralSupport ?? null,
        totalCentralUcReceived: financialDetails.totalCentralUcReceived ?? null,
        centralUcPercent,
        pfmsBillSubmnDate: pfms.bill_date_pfms || null,
        pfmsId: pfms.unique_txn_id || null,
        centralShare: financialDetails.centralSupport ?? null,
        stateShare: financialDetails.stateSupport ?? null,
        billAmount: pfms.net_amount ?? null,
        voucherDate: pfms.bill_date_pfms || null,
        totalExpenditure,
        utilization,
        remarks: pfms.remarks ?? null,
        currentBillStatus: mappedCurrentBillStatus,
      };
    });

    const data = mappedRows;
    const totalRecords = Number(count) || 0;
    const totalPages = Math.ceil(totalRecords / size);

    return {
      page,
      size,
      totalRecords,
      totalPages,
      data,
    };
  }

  async getSparshDashboardCountsData() {
    const [row] = await db.sequelize.query(
      `
      WITH "computedStatuses" AS (
        SELECT
          CASE
            WHEN p."billStatus" IS NOT NULL AND BTRIM(p."billStatus") <> '' THEN p."billStatus"
            WHEN p."projectId" IS NOT NULL
              AND BTRIM(p."projectId") <> ''
              AND p."net_amount" IS NOT NULL
              AND pfd."centralSupport" IS NOT NULL
              AND pfd."totalCentralUcReceived" IS NOT NULL
              AND pfd."total_billed_amount" IS NOT NULL
              AND (
                (pfd."centralSupport")
                - ((pfd."totalCentralUcReceived") + pfd."total_billed_amount")
              ) >= p."net_amount"
            THEN 'Approved'
            ELSE 'Pending'
          END AS "status"
        FROM "pfmsData" p
        LEFT JOIN "projects" pr ON pr."projectUniqueId" = p."projectId"
        LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = pr."Id"
      )
      SELECT
        COUNT(*)::int AS "totalBills",
        COUNT(*)::int AS "totalBillsAtMinistry",
        0::int AS "totalBillsPendingAtState",
        SUM(CASE WHEN LOWER("status") = 'approved' THEN 1 ELSE 0 END)::int AS "totalApprovedBillsAtMinistry",
        SUM(CASE WHEN LOWER("status") = 'rejected' THEN 1 ELSE 0 END)::int AS "totalRejectedBillsAtMinistry",
        SUM(CASE WHEN LOWER("status") = 'pending' THEN 1 ELSE 0 END)::int AS "totalPendingBillsAtMinistry"
      FROM "computedStatuses"
      `,
      { type: db.Sequelize.QueryTypes.SELECT }
    );

    return {
      totalBills: Number(row?.totalBills) || 0,
      totalBillsAtMinistry: Number(row?.totalBillsAtMinistry) || 0,
      totalBillsPendingAtState: Number(row?.totalBillsPendingAtState) || 0,
      totalApprovedBillsAtMinistry: Number(row?.totalApprovedBillsAtMinistry) || 0,
      totalRejectedBillsAtMinistry: Number(row?.totalRejectedBillsAtMinistry) || 0,
      totalPendingBillsAtMinistry: Number(row?.totalPendingBillsAtMinistry) || 0,
    };
  }

  /**
   * Retrieves all query logs for a given voucher with decrypted querier name/phone.
   * @param {string} voucherId
   * @returns {Promise<Array>} List of formatted query logs
   */
  async getQueryLogsForVoucher(voucherId) {
    const voucher = await vouchers.findByPk(voucherId);
    if (!voucher) throw new Error("Voucher not found");

    const logs = await db.voucherQueryLogs.findAll({
      where: { voucherId },
      include: [
        {
          model: db.users,
          as: "querier",
          attributes: ["name", "phoneNumber"],
        },
        {
          model: db.voucherQueryMessages,
          as: "messages",
          include: [{ model: db.users, as: "sender", attributes: ["name", "phoneNumber"] }]
        }
      ],
      order: [["createdAt", "DESC"]],
    });

    const KEY = process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY;
    const decryptedLogs = await Promise.all(
      logs.map(async (log) => {
        const logJson = log.toJSON();
        if (logJson.querier?.name) {
          try {
            logJson.querier.name = await decryptStringWithPrivateKey(String(logJson.querier.name), KEY);
          } catch { /* ignore decryption errors */ }
        }
        if (logJson.querier?.phoneNumber) {
          try {
            logJson.querier.phoneNumber = await decryptStringWithPrivateKey(String(logJson.querier.phoneNumber), KEY);
          } catch { /* ignore decryption errors */ }
        }
        if (Array.isArray(logJson.messages)) {
          for (const msg of logJson.messages) {
            if (msg.sender?.name) {
              try {
                msg.sender.name = await decryptStringWithPrivateKey(String(msg.sender.name), KEY);
              } catch { /* ignore decryption errors */ }
            }
            if (msg.sender?.phoneNumber) {
              try {
                msg.sender.phoneNumber = await decryptStringWithPrivateKey(String(msg.sender.phoneNumber), KEY);
              } catch { /* ignore decryption errors */ }
            }
          }
        }
        return logJson;
      })
    );

    return decryptedLogs.map((log) => {
      let chatMessages = [];
      if (log.messages && log.messages.length > 0) {
        chatMessages = log.messages.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).map((msg) => ({
          id: msg.Id,
          senderId: msg.senderId,
          senderName: msg.sender ? msg.sender.name : null,
          senderRole: msg.senderRole,
          message: msg.message,
          createdAt: msg.createdAt,
        }));
      } else {
        chatMessages.push({
          id: `${log.Id}-q`,
          senderId: log.queriedBy,
          senderName: log.querier ? log.querier.name : null,
          senderRole: log.level,
          message: log.queryText,
          createdAt: log.queryRaisedAt,
        });
        if (log.queryResponse) {
          chatMessages.push({
            id: `${log.Id}-r`,
            senderId: null,
            senderName: "Implementing Agency/District/State",
            senderRole: "Creator",
            message: log.queryResponse,
            createdAt: log.queryRespondedAt,
          });
        }
      }

      return {
        id: log.Id,
        queryUniqueId: log.queryUniqueId,
        level: log.level,
        queriedBy: log.querier ? log.querier.name : null,
        queryText: log.queryText,
        queryRaisedAt: log.queryRaisedAt,
        queryResponse: log.queryResponse,
        queryRespondedAt: log.queryRespondedAt,
        status: log.status,
        messages: chatMessages,
      };
    });
  }
}

module.exports = new VoucherService();
