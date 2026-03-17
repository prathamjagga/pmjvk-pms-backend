const db = require("../models");
const vouchers = db.vouchers;
const voucherApprovals = db.voucherApprovals;
const attachments = db.attachments;

class VoucherService {

  /**
   * Creates a new voucher and initializes the approval steps.
   * @param {Object} data - Voucher data (number, project, amount, etc.)
   * @returns {Promise<vouchers>} The created voucher
   */
  async createVoucher(data) {
    const { voucherNumber, projectId, expenseType, amount, description, createdBy, voucherDate, attachment, creatorRole, pfmsId } = data;

    // Use a transaction to ensure atomicity
    return await db.sequelize.transaction(async (t) => {

      // If State user creates the voucher, no district/ministry approval needed
      const isStateCreator = creatorRole === 'State' || creatorRole === 'Test Admin' || creatorRole === 'SA' || creatorRole === 'State Agency';

      const newVoucher = await vouchers.create({
        voucherNumber,
        projectId,
        expenseType,
        amount,
        description,
        createdBy,
        voucherDate: voucherDate || new Date(),
        status: 'Pending', // Ministry approval pending
        currentStage: isStateCreator ? 'L3' : 'L1',
        pfmsId
      }, { transaction: t });

      // Define the approval workflow based on creator role
      const approvalSteps = isStateCreator
        ? [
            // State created — District (L1) NA, State (L2) Approved, Ministry (L3) Pending
            { level: 'L1', status: 'NA', remarks: 'Not applicable: created by State', voucherId: newVoucher.Id },
            { level: 'L2', status: 'Approved', remarks: 'Auto-approved: created by State', voucherId: newVoucher.Id },
            { level: 'L3', status: 'Pending', remarks: 'Awaiting action', voucherId: newVoucher.Id }
          ]
        : [
            { level: 'L1', status: 'Pending', remarks: 'Awaiting action', voucherId: newVoucher.Id },
            { level: 'L2', status: 'Waiting', remarks: 'Awaiting previous approval', voucherId: newVoucher.Id },
            { level: 'L3', status: 'Waiting', remarks: 'Awaiting previous approval', voucherId: newVoucher.Id }
          ];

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

      // Update voucher fields
      await voucher.update({ 
        ...otherData, 
        updatedBy: userId, 
        status: 'Pending', 
        currentStage: isStateCreator ? 'L3' : 'L1' 
      }, { transaction: t });

      // Reset or set approval levels
      await voucherApprovals.update(
        { 
          status: isStateCreator ? 'NA' : 'Pending', 
          remarks: isStateCreator ? 'Not applicable: created by State' : 'Awaiting action', 
          approvedBy: null, 
          actionDate: null 
        },
        { where: { voucherId: id, level: 'L1' }, transaction: t }
      );
      await voucherApprovals.update(
        { 
          status: isStateCreator ? 'Approved' : 'Waiting', 
          remarks: isStateCreator ? 'Auto-approved: created by State' : 'Awaiting previous approval', 
          approvedBy: null, 
          actionDate: null 
        },
        { where: { voucherId: id, level: 'L2' }, transaction: t }
      );
      await voucherApprovals.update(
        { 
          status: isStateCreator ? 'Pending' : 'Waiting', 
          remarks: isStateCreator ? 'Awaiting action' : 'Awaiting previous approval', 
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
}

module.exports = new VoucherService();
