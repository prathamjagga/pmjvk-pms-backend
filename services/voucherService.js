const db = require("../models");
const vouchers = db.vouchers;
const voucherApprovals = db.voucherApprovals;
const attachments = db.attachments;
const { parseYyyyMmDd } = require("../utils/date");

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
      const parts = Number(amount).toFixed(4).split(".");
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
    const { voucherNumber, projectId, expenseType, amount, description, createdBy, voucherDate, attachment, creatorRole, pfmsId } = data;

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
        status: 'Pending', // Ministry approval pending
        currentStage: isStateCreator ? 'L3' : (isDistrictCreator ? 'L2' : 'L1'),
        pfmsId,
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
        // District created — District (L1) NA, State (L2) Pending, Ministry (L3) Pending
        approvalSteps = [
          { level: 'L1', status: 'NA', remarks: 'Not applicable: created by District', voucherId: newVoucher.Id },
          { level: 'L2', status: 'Pending', remarks: 'Awaiting action', voucherId: newVoucher.Id },
          { level: 'L3', status: 'Pending', remarks: 'Awaiting action', voucherId: newVoucher.Id }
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

    return {
      data: rows,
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

    return await vouchers.findAll({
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
    return voucher;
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

      // Update voucher fields
      await voucher.update({
        ...otherData,
        updatedBy: userId,
        status: 'Pending',
        currentStage: isStateCreator ? 'L3' : (isDistrictCreator ? 'L2' : 'L1'),
        isActive: true
      }, { transaction: t });

      // Reset or set approval levels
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
          status: isStateCreator ? 'NA' : 'Pending',
          remarks: isStateCreator ? 'Not applicable: created by State' : 'Awaiting action',
          approvedBy: null,
          actionDate: null
        },
        { where: { voucherId: id, level: 'L2' }, transaction: t }
      );
      await voucherApprovals.update(
        {
          status: 'Pending',
          remarks: 'Awaiting action',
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

    const page = Math.max(parseInt(query.page, 10) || 1, 1);
    const size = Math.max(parseInt(query.size, 10) || 10, 1);
    const offset = (page - 1) * size;

    const whereParts = [`v."isActive" = true`];
    const replacements = { limit: size, offset };

    if (stateId) {
      whereParts.push(`p."stateId" = :stateId`);
      replacements.stateId = stateId;
    }
    if (districtId) {
      whereParts.push(`p."districtId" = :districtId`);
      replacements.districtId = districtId;
    }

    const fromDate = parseYyyyMmDd(billDateFrom);
    if (fromDate) {
      whereParts.push(`v."voucherDate" >= :billDateFrom`);
      replacements.billDateFrom = fromDate;
    }

    const toDate = parseYyyyMmDd(billDateTo);
    if (toDate) {
      whereParts.push(`v."voucherDate" <= :billDateTo`);
      replacements.billDateTo = toDate;
    }

    if (currentBillStatus === "Approved by Ministry") {
      whereParts.push(`
        EXISTS (
          SELECT 1
          FROM "voucherApprovals" va
          WHERE va."voucherId" = v."Id"
            AND va."level" = 'L3'
            AND va."status" = 'Approved'
        )
      `);
    } else if (currentBillStatus === "Rejected by Ministry") {
      whereParts.push(`
        EXISTS (
          SELECT 1
          FROM "voucherApprovals" va
          WHERE va."voucherId" = v."Id"
            AND va."level" = 'L3'
            AND va."status" = 'Rejected'
        )
      `);
    } else if (currentBillStatus === "Pending") {
      whereParts.push(`
        NOT EXISTS (
          SELECT 1
          FROM "voucherApprovals" va
          WHERE va."voucherId" = v."Id"
            AND va."level" = 'L3'
            AND va."status" IN ('Approved', 'Rejected')
        )
      `);
    }

    const whereClause = whereParts.join(" AND ");

    const [totalRow] = await db.sequelize.query(
      `
      SELECT COUNT(*)::int AS "total"
      FROM "vouchers" v
      LEFT JOIN "projects" p ON p."Id" = v."projectId"
      WHERE ${whereClause}
      `,
      { type: db.Sequelize.QueryTypes.SELECT, replacements }
    );

    const rows = await db.sequelize.query(
      `
      SELECT
        v."Id" AS "Id",
        v."createdAt" AS "createdAt",
        p."Id" AS "projectId",
        p."projectName" AS "projectName",
        p."projectUniqueId" AS "projectUniqueId",
        p."stateId" AS "stateId",
        s."name" AS "stateName",
        p."districtId" AS "districtId",
        d."name" AS "districtName",
        pfd."totalCostApproved" AS "totalCostApproved",
        pfd."centralShareApproved" AS "centralShareApproved",
        pfd."totalCentralUcReceived" AS "totalCentralUcReceived",
        CASE
          WHEN pfd."totalCentralUcReceived" IS NULL
            OR pfd."centralShareApproved" IS NULL
            OR pfd."centralShareApproved" = 0
          THEN NULL
          ELSE (pfd."totalCentralUcReceived" * 100.0 / pfd."centralShareApproved")
        END AS "centralUcPercent",
        v."pfmsBillSubmnDate" AS "pfmsBillSubmnDate",
        v."pfmsId" AS "pfmsId",
        pfd."centralSupport" AS "centralShare",
        pfd."stateSupport" AS "stateShare",
        v."amount" AS "billAmount",
        v."voucherDate" AS "voucherDate",
        NULL::text AS "totalExpenditure",
        NULL::text AS "utilization",
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'level', va."level",
                'status', va."status",
                'remarks', va."remarks"
              )
              ORDER BY va."level"
            )
            FROM "voucherApprovals" va
            WHERE va."voucherId" = v."Id"
          ),
          '[]'::json
        ) AS "voucherApprovalRemarks",
        CASE
          WHEN EXISTS (
            SELECT 1
            FROM "voucherApprovals" va
            WHERE va."voucherId" = v."Id"
              AND va."level" = 'L3'
              AND va."status" = 'Approved'
          ) THEN 'Approved by Ministry'
          WHEN EXISTS (
            SELECT 1
            FROM "voucherApprovals" va
            WHERE va."voucherId" = v."Id"
              AND va."level" = 'L3'
              AND va."status" = 'Rejected'
          ) THEN 'Rejected by Ministry'
          ELSE 'Pending'
        END AS "currentBillStatus"
      FROM "vouchers" v
      LEFT JOIN "projects" p ON p."Id" = v."projectId"
      LEFT JOIN "states" s ON s."Id" = p."stateId"
      LEFT JOIN "districts" d ON d."Id" = p."districtId"
      LEFT JOIN "projectFinancialDetails" pfd ON pfd."projectId" = p."Id"
      WHERE ${whereClause}
      ORDER BY v."createdAt" DESC
      LIMIT :limit
      OFFSET :offset
      `,
      { type: db.Sequelize.QueryTypes.SELECT, replacements }
    );

    const totalRecords = Number(totalRow?.total) || 0;
    const totalPages = Math.ceil(totalRecords / size);

    return {
      page,
      size,
      totalRecords,
      totalPages,
      data: rows,
    };
  }

  async getSparshDashboardCountsData() {
    const [row] = await db.sequelize.query(
      `
      SELECT
        COUNT(*) AS "totalBills",
        SUM(
          CASE WHEN EXISTS (
            SELECT 1
            FROM "voucherApprovals" va
            WHERE va."voucherId" = v."Id"
              AND va."level" = 'L3'
              AND va."status" = 'Pending'
          ) THEN 1 ELSE 0 END
        ) AS "totalBillsAtMinistry",
        SUM(
          CASE WHEN EXISTS (
            SELECT 1
            FROM "voucherApprovals" va
            WHERE va."voucherId" = v."Id"
              AND va."level" = 'L2'
              AND va."status" = 'Pending'
          ) THEN 1 ELSE 0 END
        ) AS "totalBillsPendingAtState",
        SUM(
          CASE WHEN EXISTS (
            SELECT 1
            FROM "voucherApprovals" va
            WHERE va."voucherId" = v."Id"
              AND va."level" = 'L3'
              AND va."status" = 'Approved'
          ) THEN 1 ELSE 0 END
        ) AS "totalApprovedBillsAtMinistry",
        SUM(
          CASE WHEN EXISTS (
            SELECT 1
            FROM "voucherApprovals" va
            WHERE va."voucherId" = v."Id"
              AND va."level" = 'L3'
              AND va."status" = 'Rejected'
          ) THEN 1 ELSE 0 END
        ) AS "totalRejectedBillsAtMinistry",
        SUM(
          CASE WHEN EXISTS (
            SELECT 1
            FROM "voucherApprovals" va
            WHERE va."voucherId" = v."Id"
              AND va."level" = 'L3'
              AND va."status" = 'Pending'
          ) THEN 1 ELSE 0 END
        ) AS "totalPendingBillsAtMinistry"
      FROM "vouchers" v
      WHERE v."isActive" = true
      `,
      { type: db.Sequelize.QueryTypes.SELECT }
    );

    const counts = {
      totalBills: 0,
      totalBillsAtMinistry: 0,
      totalBillsPendingAtState: 0,
      totalApprovedBillsAtMinistry: 0,
      totalRejectedBillsAtMinistry: 0,
      totalPendingBillsAtMinistry: 0,
    };

    if (row) {
      counts.totalBills = Number(row.totalBills) || 0;
      counts.totalBillsAtMinistry = Number(row.totalBillsAtMinistry) || 0;
      counts.totalBillsPendingAtState = Number(row.totalBillsPendingAtState) || 0;
      counts.totalApprovedBillsAtMinistry = Number(row.totalApprovedBillsAtMinistry) || 0;
      counts.totalRejectedBillsAtMinistry = Number(row.totalRejectedBillsAtMinistry) || 0;
      counts.totalPendingBillsAtMinistry = Number(row.totalPendingBillsAtMinistry) || 0;
    }

    return counts;
  }
}

module.exports = new VoucherService();
