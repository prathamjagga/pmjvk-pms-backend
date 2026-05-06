const db = require("../models");
const vouchers = db.vouchers;
const voucherApprovals = db.voucherApprovals;
const attachments = db.attachments;
const { parseYyyyMmDd } = require("../utils/date");
const { decryptStringWithPrivateKey } = require("../utils/crypto");

class VoucherService {

  /**
   * Validates a voucher amount against project financials and sharing ratio.
   * Returns an object with isValid flag, message (when invalid), numericAmount and project.
   */
  async validateVoucherAmountForProject(projectId, rawAmount) {
    const numericAmount =
      typeof rawAmount === "string" ? parseFloat(rawAmount) : rawAmount;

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

    if (!project || !project.projectUniqueId) {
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
   * Creates a new voucher and initializes the approval steps.
   * @param {Object} data - Voucher data (number, project, amount, etc.)
   * @returns {Promise<vouchers>} The created voucher
   */
  async createVoucher(data) {
    const {
      voucherNumber, projectId, expenseType, amount, description, createdBy,
      voucherDate, attachment, creatorRole, pfmsId,
      billNumber, invoiceDate, contractorId,
      deductions, // Array of { headDeductionId, deductionAmount }
    } = data;

    // Use a transaction to ensure atomicity
    return await db.sequelize.transaction(async (t) => {

      // If State user creates the voucher, no district approval needed
      const isStateCreator = creatorRole === 'State' || creatorRole === 'Test Admin' || creatorRole === 'SA' || creatorRole === 'State Agency';
      const isDistrictCreator = creatorRole === 'District' || creatorRole === 'DA' || creatorRole === 'District Agency';

      const newVoucher = await vouchers.create({
        voucherNumber,
        projectId,
        expenseType,
        amount,
        description,
        createdBy,
        voucherDate: voucherDate || new Date(),
        status: 'Pending',
        currentStage: isStateCreator ? 'L3' : (isDistrictCreator ? 'L2' : 'L1'),
        pfmsId,
        billNumber: billNumber || null,
        invoiceDate: invoiceDate || null,
        contractorId: contractorId || null,
        netPayment: null, // Will be calculated below
        isActive: true
      }, { transaction: t });

      // Define the approval workflow based on creator role
      let approvalSteps = [];
      if (isStateCreator) {
        // State created — District (L1) NA, State (L2) NA, Ministry (L3) Pending
        approvalSteps = [
          { level: 'L1', status: 'NA', remarks: 'Not applicable: created by State', voucherId: newVoucher.Id },
          { level: 'L2', status: 'NA', remarks: 'Not applicable: created by State', voucherId: newVoucher.Id },
          { level: 'L3', status: 'Pending', remarks: 'Awaiting action', voucherId: newVoucher.Id }
        ];
      } else if (isDistrictCreator) {
        // District created — District (L1) NA, State (L2) Pending, Ministry (L3) Waiting
        approvalSteps = [
          { level: 'L1', status: 'NA', remarks: 'Not applicable: created by District', voucherId: newVoucher.Id },
          { level: 'L2', status: 'Pending', remarks: 'Awaiting action', voucherId: newVoucher.Id },
          { level: 'L3', status: 'Waiting', remarks: 'Awaiting previous approval', voucherId: newVoucher.Id }
        ];
      } else {
        // Default Logic (e.g. IA)
        approvalSteps = [
          { level: 'L1', status: 'Pending', remarks: 'Awaiting action', voucherId: newVoucher.Id },
          { level: 'L2', status: 'Waiting', remarks: 'Awaiting previous approval', voucherId: newVoucher.Id },
          { level: 'L3', status: 'Waiting', remarks: 'Awaiting previous approval', voucherId: newVoucher.Id }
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
          let finalAmount = parseFloat(d.deductionAmount) || 0;
          
          // Auto-calculate if amount is 0/null and master has a percentage rate
          if (finalAmount === 0 && master && master.type === 'PERCENTAGE' && master.rate) {
            finalAmount = (parseFloat(amount) * parseFloat(master.rate)) / 100;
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
      const netPayment = parseFloat(amount) - totalDeductions;
      await newVoucher.update({ netPayment }, { transaction: t });

      // If an attachment was provided, store it in the attachments table
      if (attachment && attachment.path) {
        await attachments.create({
          entityId: newVoucher.Id,
          entityType: 'VOUCHER',
          attachmentType: attachment.attachmentType || null,
          name: attachment.name || null,
          path: attachment.path,
          createdBy,
        }, { transaction: t });
      }

      return newVoucher;
    });
  }

  /**
   * Retrieves all vouchers with their approval history.
   * @returns {Promise<Array<vouchers>>} List of vouchers
   */
  async getAllVouchers(query) {
    const { page = 1, limit = 10, search, status, projectId } = query;
    const offset = (page - 1) * limit;

    const where = {};
    if (status) where.status = status;
    if (projectId) where.projectId = projectId;
    if (search) where.voucherNumber = { [db.Sequelize.Op.like]: `%${search}%` };

    const { count, rows } = await vouchers.findAndCountAll({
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
      order: [['createdAt', 'DESC']],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    const decryptedRows = await Promise.all(
      rows.map(async (row) => {
        const rowJson = row.toJSON();

        if (rowJson.creator?.name) {
          try {
            rowJson.creator.name = await decryptStringWithPrivateKey(
              String(rowJson.creator.name),
              process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
            );
          } catch (error) {}
        }

        if (Array.isArray(rowJson.approvals)) {
          for (const approval of rowJson.approvals) {
            if (approval?.approver?.name) {
              try {
                approval.approver.name = await decryptStringWithPrivateKey(
                  String(approval.approver.name),
                  process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
                );
              } catch (error) {}
            }
            if (approval?.approver?.phoneNumber) {
              try {
                approval.approver.phoneNumber = await decryptStringWithPrivateKey(
                  String(approval.approver.phoneNumber),
                  process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
                );
              } catch (error) {}
            }
          }
        }

        return rowJson;
      })
    );

    return {
      data: decryptedRows,
      total: count,
      page: parseInt(page)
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

    return Promise.all(
      rows.map(async (row) => {
        const rowJson = row.toJSON();

        if (rowJson.creator?.name) {
          try {
            rowJson.creator.name = await decryptStringWithPrivateKey(
              String(rowJson.creator.name),
              process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
            );
          } catch (error) {}
        }

        if (Array.isArray(rowJson.approvals)) {
          for (const approval of rowJson.approvals) {
            if (approval?.approver?.name) {
              try {
                approval.approver.name = await decryptStringWithPrivateKey(
                  String(approval.approver.name),
                  process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
                );
              } catch (error) {}
            }
            if (approval?.approver?.phoneNumber) {
              try {
                approval.approver.phoneNumber = await decryptStringWithPrivateKey(
                  String(approval.approver.phoneNumber),
                  process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
                );
              } catch (error) {}
            }
          }
        }

        return rowJson;
      })
    );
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
      ]
    });

    if (!voucher) {
      throw new Error('Voucher not found');
    }
    const voucherJson = voucher.toJSON();

    if (voucherJson.creator?.name) {
      try {
        voucherJson.creator.name = await decryptStringWithPrivateKey(
          String(voucherJson.creator.name),
          process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
        );
      } catch (error) {}
    }

    if (Array.isArray(voucherJson.approvals)) {
      for (const approval of voucherJson.approvals) {
        if (approval?.approver?.name) {
          try {
            approval.approver.name = await decryptStringWithPrivateKey(
              String(approval.approver.name),
              process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
            );
          } catch (error) {}
        }
        if (approval?.approver?.phoneNumber) {
          try {
            approval.approver.phoneNumber = await decryptStringWithPrivateKey(
              String(approval.approver.phoneNumber),
              process.env.LOGIN_CREDENTIALS_DECRYPTION_PRIVATE_KEY
            );
          } catch (error) {}
        }
      }
    }

    return voucherJson;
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
    // Find the specific approval step
    const approvalStep = await voucherApprovals.findOne({
      where: { voucherId, level }
    });

    if (!approvalStep) {
      throw new Error('Approval step not found');
    }

    // Update the current step
    await approvalStep.update({
      status,
      remarks, // Save the remarks
      approvedBy: approverId, // Save the approver's ID
      actionDate: new Date(),
    });

    // Handle workflow transitions
    if (status === 'Approved') {
      await this._handleApprovalTransition(voucherId, level);
    } else if (status === 'Rejected') {
      // If rejected, the entire voucher is rejected
      await vouchers.update({ status: 'Rejected', currentStage: 'Rejected' }, { where: { Id: voucherId } });
      // Mark all other non-completed steps as Rejected
      await voucherApprovals.update(
        { status: 'Rejected', remarks: `Process terminated due to rejection at ${level}` },
        { where: { voucherId, status: ['Pending', 'Waiting'] } }
      );
    }

    return approvalStep;
  }

  /**
   * Internal method to handle logic when a step is approved.
   * Moves the next step from 'Waiting' to 'Pending'.
   */
  async _handleApprovalTransition(voucherId, currentLevel) {
    const nextLevels = {
      'L1': 'L2',
      'L2': 'L3'
    };

    const nextLevel = nextLevels[currentLevel];

    if (nextLevel) {
      // Activate the next level
      await voucherApprovals.update(
        { status: 'Pending' },
        { where: { voucherId, level: nextLevel } }
      );
      // Update voucher current stage
      await vouchers.update({ currentStage: nextLevel }, { where: { Id: voucherId } });
    } else if (currentLevel === 'L3') {
      // If L3 (Ministry) is approved, the whole voucher is approved
      await vouchers.update({ status: 'Approved', currentStage: 'Completed' }, { where: { Id: voucherId } });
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
      const isStateCreator = userRole === 'State' || userRole === 'Test Admin' || userRole === 'SA' || userRole === 'State Agency';
      const isDistrictCreator = userRole === 'District' || userRole === 'DA' || userRole === 'District Agency';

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

          const grossAmount = parseFloat(voucherFields.amount ?? voucher.amount) || 0;

          const deductionRows = deductions.map((d) => {
            const master = masterMap.get(d.headDeductionId);
            let finalAmount = parseFloat(d.deductionAmount) || 0;

            // Auto-calculate if amount is 0/null and master has a percentage rate
            if (finalAmount === 0 && master && master.type === 'PERCENTAGE' && master.rate) {
              finalAmount = (grossAmount * parseFloat(master.rate)) / 100;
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
        const currentGross = parseFloat(voucherFields.amount ?? voucher.amount) || 0;
        netPayment = currentGross - totalDeductions;
      }

      // Update voucher fields
      await voucher.update({
        ...voucherFields,
        netPayment,
        updatedBy: userId,
        status: 'Pending',
        currentStage: isStateCreator ? 'L3' : (isDistrictCreator ? 'L2' : 'L1'),
        isActive: true
      }, { transaction: t });

      // Reset or set approval levels based on the creator role logic
      await voucherApprovals.update(
        {
          status: (isStateCreator || isDistrictCreator) ? 'NA' : 'Pending',
          remarks: isStateCreator ? 'Not applicable: created by State' : (isDistrictCreator ? 'Not applicable: created by District' : 'Awaiting action'),
          approvedBy: null,
          actionDate: null
        },
        { where: { voucherId: id, level: 'L1' }, transaction: t }
      );
      await voucherApprovals.update(
        {
          status: isStateCreator ? 'NA' : (isDistrictCreator ? 'Pending' : 'Waiting'),
          remarks: isStateCreator ? 'Not applicable: created by State' : (isDistrictCreator ? 'Awaiting action' : 'Awaiting previous approval'),
          approvedBy: null,
          actionDate: null
        },
        { where: { voucherId: id, level: 'L2' }, transaction: t }
      );
      await voucherApprovals.update(
        {
          status: (isStateCreator) ? 'Pending' : 'Waiting',
          remarks: (isStateCreator) ? 'Awaiting action' : 'Awaiting previous approval',
          approvedBy: null,
          actionDate: null
        },
        { where: { voucherId: id, level: 'L3' }, transaction: t }
      );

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
    const page = Math.max(parseInt(query.page, 10) || 1, 1);
    const size = Math.max(parseInt(query.size, 10) || 10, 1);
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
          (Number(totalCentralUcReceived) * 100.0) / Number(centralSupport);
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
          (Number(totalExpenditure) * 100.0) / Number(centralSupport);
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
}

module.exports = new VoucherService();
