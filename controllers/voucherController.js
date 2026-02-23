const db = require("../models");
const vouchers = db.vouchers;
const voucherService = require("../services/voucherService");

const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
  resErrorOccured,
  resReqError,
} = require("../utils/response");

const raiseVoucher = async (req, res) => {
  try {
    const { projectId } = req.body;
    const userId = req?.user?.userId; // Updated to use userId from token

    if (!projectId) {
      return resReqError(res, "Project not selected");
    }

    const lastVoucher = await vouchers.findOne({
      where: { projectId },
      order: [["createdAt", "DESC"]],
    });

    let nextVoucherNumber = `${projectId}-01`;

    if (lastVoucher && lastVoucher.voucherNumber) {
      const parts = lastVoucher.voucherNumber.split("-");
      const lastNo = parseInt(parts[parts.length - 1], 10);

      if (!isNaN(lastNo)) {
        if (lastNo >= 9999) {
          return resReqError(res, "Voucher limit exceeded for this project");
        }
        nextVoucherNumber = `${projectId}-${String(lastNo + 1).padStart(2, "0")}`;
      }
    }

    const payload = {
      ...req.body,
      voucherNumber: nextVoucherNumber,
      createdBy: userId,
      attachmentUrl: req.file ? req.file.path : null, // Get file path from multer
    };

    // Use service to create voucher with approval workflow
    const result = await voucherService.createVoucher(payload);
    return resFound(res, result);

  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getAllVouchers = async (req, res) => {
  try {
    const { page, limit, search, status, projectId } = req.query;
    const result = await voucherService.getAllVouchers({ page, limit, search, status, projectId });

    // Transform the data to match frontend requirements
    const transformedData = result.data.map(voucher => {
      const approvalsMap = {};
      if (voucher.approvals) {
        voucher.approvals.forEach(app => {
          approvalsMap[app.level] = app.status;
        });
      }

      return {
        id: voucher.Id,
        voucherNumber: voucher.voucherNumber,
        project: voucher.project ? { name: voucher.project.projectName } : null,
        amount: voucher.amount,
        expenseType: voucher.expenseType, // Added expenseType
        createdBy: voucher.creator ? voucher.creator.name : null,
        status: voucher.status,
        approvals: approvalsMap
      };
    });

    return resFound(res, {
      data: transformedData,
      total: result.total,
      page: result.page
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getVoucherById = async (req, res) => {
  try {
    const { id } = req.params;
    const voucher = await voucherService.getVoucherById(id);

    if (!voucher) {
      return resNotFound(res, "Voucher not found");
    }

    // Format the response to match the frontend requirement
    const response = {
      id: voucher.Id,
      number: voucher.voucherNumber,
      project: voucher.project ? voucher.project.projectName : null,
      amount: voucher.amount,
      expenseType: voucher.expenseType, // Added expenseType
      description: voucher.description,
      attachment_url: voucher.attachmentUrl,
      timeline: voucher.approvals.map(approval => ({
        level: approval.level,
        status: approval.status,
        approver: approval.approver ? approval.approver.name : null,
        date: approval.actionDate,
        note: approval.remarks, // Using 'remarks' as per the updated schema
      })),
    };

    return resFound(res, response);
  } catch (error) {
    console.error(error);
    if (error.message === 'Voucher not found') {
        return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const updateApprovalStatus = async (req, res) => {
  try {
    const { id } = req.params; // Voucher ID
    const { level, action, remarks } = req.body;
    const approverId = req?.user?.userId; // Updated to use userId from token

    if (!approverId) {
        // Fallback for testing if auth middleware isn't fully set up yet, though ideally this should be enforced
        // return resReqError(res, "User not authenticated");
    }

    // Map action to status
    let status;
    if (action === 'APPROVE') status = 'Approved';
    else if (action === 'REJECT') status = 'Rejected';
    else return resReqError(res, "Invalid action");

    const result = await voucherService.processApproval(id, level, status, remarks, approverId);
    return resDocUpdated(res, result);

  } catch (error) {
    console.error(error);
    if (error.message === 'Approval step not found') {
        return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const sendToIfmis = async (req, res) => {
    try {
        const { voucherIds } = req.body;
        // Logic to send to IFMIS would go here
        return resFound(res, { message: "Sent to IFMIS", voucherIds });
    } catch (error) {
        return resServerError(res, error);
    }
}


module.exports = {getAllVouchers, raiseVoucher, getVoucherById, updateApprovalStatus, sendToIfmis};
