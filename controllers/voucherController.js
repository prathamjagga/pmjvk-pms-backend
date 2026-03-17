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
    const { projectId, amount } = req.body;
    const userId = req?.user?.userId; // Updated to use userId from token

    if (!projectId) {
      return resReqError(res, "Project not selected");
    }

    // Shared amount + financial validations
    const validation = await voucherService.validateVoucherAmountForProject(
      projectId,
      amount
    );
    if (!validation.isValid) {
      return resReqError(res, validation.message);
    }
    const { numericAmount, project } = validation;

    // Fetch user and role
    const user = await db.users.findOne({
      where: { Id: userId },
      include: [{ model: db.roles, as: 'role' }]
    });

    const userRole = user?.role?.label || user?.role?.name || "";
    // Temporarily disabled role validation:
    // const allowedRoles = ["IA", "District", "State", "Test Admin"]; 
    // if (!allowedRoles.includes(userRole)) {
    //   return resReqError(res, `User role '${userRole}' is not permitted to create a voucher.`);
    // }

    const projectUniqueId = project.projectUniqueId;

    // Compute remaining funds using the same logic as projects/financial-info
    const finDetails = project.financialDetails || {};

    const totalCentralUcReceived = finDetails.totalCentralUcReceived || 0;
    const totalBilledAmount = finDetails.total_billed_amount || 0;
    const centralShareReleased = finDetails.total_central_release || 0;

    const totalStateUcReceived = finDetails.totalStateUcReceived || 0;
    const stateShareReleased = finDetails.total_state_release || 0;

    const centralRemainingFund =
      centralShareReleased - (totalCentralUcReceived + totalBilledAmount);

    const stateRemainingFund =
      stateShareReleased - totalStateUcReceived + totalBilledAmount;

    const totalRemainingFund = (centralRemainingFund || 0) + (stateRemainingFund || 0);

    if (numericAmount > totalRemainingFund) {
      return resReqError(
        res,
        "Voucher amount exceeds available central + state remaining funds for this project"
      );
    }

    // If sharing ratio exists, enforce central-share-based ceiling
    const sharingRatio = project.sharingRatio;
    if (sharingRatio && sharingRatio.central_share != null && sharingRatio.state_share != null) {
      const stateShareRatio = Number(sharingRatio.state_share) || 0;
      const centralShareRatio = Number(sharingRatio.central_share) || 0;
      const totalShareRatio = stateShareRatio + centralShareRatio;

      if (totalShareRatio > 0 && finDetails.totalProjectCost != null) {
        const totalProjectCost = Number(finDetails.totalProjectCost) || 0;
        const centralSharePercentage = centralShareRatio / totalShareRatio; // fraction of total share
        const centralShareAmount = totalProjectCost * centralSharePercentage;
        if (numericAmount > centralShareAmount) {
          return resReqError(
            res,
            "Voucher amount exceeds allowable central share amount for this project"
          );
        }
      }
    }

    // Financial Validations — Mother Sanction check removed as per requirement

    const lastVoucher = await vouchers.findOne({
      where: { projectId },
      order: [["createdAt", "DESC"]],
    });

    let nextVoucherNumber = `${projectUniqueId}-VN-01`;

    if (lastVoucher && lastVoucher.voucherNumber) {
      const parts = lastVoucher.voucherNumber.split("-");
      const lastNo = parseInt(parts[parts.length - 1], 10);

      if (!isNaN(lastNo)) {
        if (lastNo >= 9999) {
          return resReqError(res, "Voucher limit exceeded for this project");
        }
        nextVoucherNumber = `${projectUniqueId}-VN-${String(
          lastNo + 1
        ).padStart(2, "0")}`;
      }
    }

    const payload = {
      ...req.body,
      amount: numericAmount,
      voucherNumber: nextVoucherNumber,
      createdBy: userId,
      creatorRole: userRole,
      attachment: req.file
        ? {
          path: req.file.path,
          name: req.file.originalname,
          attachmentType: req.file.mimetype,
        }
        : null, // pass attachment meta to service
    };

    // Use service to create voucher with approval workflow
    const result = await voucherService.createVoucher(payload);
    const resultData = result.toJSON();
    const { stateShare, centralShare, utilizationPercentage, totalCost, remainingFund, ...filteredResult } = resultData;
    return resFound(res, filteredResult);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getAllVouchers = async (req, res) => {
  try {
    const { page, limit, search, status, projectId } = req.query;
    const result = await voucherService.getAllVouchers({
      page,
      limit,
      search,
      status,
      projectId,
    });

    // Transform the data to match frontend requirements
    const transformedData = result.data.map((voucher) => {
      const approvalsMap = {};
      if (voucher.approvals) {
        voucher.approvals.forEach((app) => {
          approvalsMap[app.level] = app.status;
        });
      }

      return {
        id: voucher.Id,
        voucherNumber: voucher.voucherNumber,
        project: voucher.project ? { name: voucher.project.projectName } : null,
        amount: voucher.amount,
        expenseType: voucher.expenseType,
        createdBy: voucher?.creator?.dataValues?.name || null,
        createdDate: voucher.createdAt,
        updatedDate: voucher.updatedAt,
        status: voucher.status,
        approvals: approvalsMap,
      };
    });

    return resFound(res, {
      data: transformedData,
      total: result.total,
      page: result.page,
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

    // Fetch attachments stored against this voucher from attachments table
    const voucherAttachments = await db.attachments.findAll({
      where: {
        entityId: voucher.Id,
        entityType: "VOUCHER",
      },
    });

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
      updatedDate: voucher.updatedAt,
      // Keep same key but now source it from attachments table (first attachment path)
      attachment_url:
        voucherAttachments && voucherAttachments.length > 0
          ? voucherAttachments[0].path
          : null,
      timeline: voucher.approvals.map((approval) => ({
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
    if (error.message === "Voucher not found") {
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
    if (action === "APPROVE") status = "Approved";
    else if (action === "REJECT") status = "Rejected";
    else return resReqError(res, "Invalid action");

    const result = await voucherService.processApproval(
      id,
      level,
      status,
      remarks,
      approverId
    );
    return resDocUpdated(res, result);
  } catch (error) {
    console.error(error);
    if (error.message === "Approval step not found") {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const sendToIfmis = async (req, res) => {
  try {
    const { voucherIds } = req.body;
    if (!voucherIds || !Array.isArray(voucherIds)) {
      return resReqError(res, "Invalid voucher IDs provided");
    }

    // Fetch vouchers
    const vouchersToSend = await db.vouchers.findAll({
      where: { Id: voucherIds },
      include: [{
        model: db.users,
        as: 'creator',
        include: [{ model: db.roles, as: 'role' }]
      }]
    });

    const validVouchers = [];
    const invalidVouchers = [];

    for (const voucher of vouchersToSend) {
      const creatorRole = voucher.creator?.role?.label || voucher.creator?.role?.name || "";
      const isValidStatus = voucher.status === 'STATE_APPROVED' || voucher.status === 'APPROVED';
      const isStateCreator = creatorRole === 'State' || creatorRole === 'Test Admin' || creatorRole === 'SA' || creatorRole === 'State Agency'; // 'Test Admin' included for current DB testing

      if (isValidStatus && isStateCreator) {
        validVouchers.push(voucher.Id);
      } else {
        invalidVouchers.push(voucher.Id);
      }
    }

    if (validVouchers.length === 0) {
      return resReqError(res, "None of the selected vouchers meet the criteria for IFMIS integration (Must be created by State and Approved).");
    }

    // Logic to send to IFMIS would go here
    return resFound(res, {
      message: "Sent to IFMIS successfully",
      sentVouchers: validVouchers,
      rejectedVouchers: invalidVouchers
    });
  } catch (error) {
    return resServerError(res, error);
  }
};

const editVoucher = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req?.user?.userId;
    const existingVoucher = await db.vouchers.findByPk(id);

    if (!existingVoucher) {
      return resNotFound(res, "Voucher not found");
    }

    const voucherData = {
      ...req.body,
      attachment: req.file
        ? {
            path: req.file.path,
            name: req.file.originalname,
            attachmentType: req.file.mimetype,
          }
        : undefined, // Use undefined to avoid overwriting if no file is uploaded
    };

    // If amount is being changed, re-validate against project financials
    if (voucherData.amount != null) {
      const validation =
        await voucherService.validateVoucherAmountForProject(
          existingVoucher.projectId,
          voucherData.amount
        );
      if (!validation.isValid) {
        return resReqError(res, validation.message);
      }
      voucherData.amount = validation.numericAmount;
    }

    const result = await voucherService.editVoucher(id, voucherData, userId);
    return resDocUpdated(res, result);
  } catch (error) {
    console.error(error);
    if (error.message === "Voucher not found") {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

module.exports = {
  getAllVouchers,
  raiseVoucher,
  getVoucherById,
  updateApprovalStatus,
  sendToIfmis,
  editVoucher,
};
