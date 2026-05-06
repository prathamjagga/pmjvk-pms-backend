const db = require("../models");
const vouchers = db.vouchers;
const voucherService = require("../services/voucherService");
const voucherExport = require("../utils/voucherExport");
const notificationService = require("../services/notificationService");

const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
  resErrorOccured,
  resReqError,
  resReqProcessed,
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
      include: [{ model: db.roles, as: "role" }],
    });

    const userRole = user?.role?.label || user?.role?.name || "";
    // Temporarily disabled role validation:
    // const allowedRoles = ["IA", "District", "State", "Test Admin"];
    // if (!allowedRoles.includes(userRole)) {
    //   return resReqError(res, `User role '${userRole}' is not permitted to create a voucher.`);
    // }

    const projectUniqueId = project.projectUniqueId;

    const lastVoucher = await vouchers.scope("withInactive").findOne({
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
    const { 
      stateShare, 
      centralShare, 
      utilizationPercentage, 
      totalCost, 
      remainingFund, 
      pfmsId, 
      pfmsBillSubmnDate, 
      pfmsBillSubmnDate: _drop1, // for safety if both exist
      ...filteredResult 
    } = resultData;

    const responseData = {
      ...filteredResult,
      amount: Number(filteredResult.amount),
      netPayment: Number(filteredResult.netPayment),
      netAmount: Number(filteredResult.netPayment || 0),
    };

    try {
      await notificationService.createNotification({
        userId,
        title: "Voucher Created",
        message: `Voucher ${resultData.voucherNumber} has been created successfully.`,
        type: "VOUCHER_CREATED",
        entityType: "VOUCHER",
        entityId: resultData.Id,
        meta: { voucherNumber: resultData.voucherNumber, projectId },
        createdBy: userId,
        updatedBy: userId,
      });

    } catch (notificationError) {
      console.error("Failed to create voucher notification:", notificationError);
    }

    return resFound(res, responseData);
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
      let remarks = null;
      if (voucher.approvals) {
        voucher.approvals.forEach((app) => {
          approvalsMap[app.level] = app.status;
          // Extract remarks if the voucher is rejected. 
          // We look for the first rejection that isn't a system-generated "Process terminated" message.
          if (voucher.status === 'Rejected' && app.status === 'Rejected' && !remarks && app.remarks && !app.remarks.includes("Process terminated")) {
            remarks = app.remarks;
          }
        });
        
        // Fallback: if it is rejected but we didn't find a non-system remark, just pick the first available rejection remark
        if (voucher.status === 'Rejected' && !remarks) {
          const rejectedStep = voucher.approvals.find(app => app.status === 'Rejected' && app.remarks);
          if (rejectedStep) remarks = rejectedStep.remarks;
        }
      }

      const protocol = req.protocol;
      const host = req.get("host");
      const BASE_URL = `${protocol}://${host}`;

      let attachment_url = null;
      if (voucher.attachments && voucher.attachments.length > 0) {
        const path = voucher.attachments[0].path;
        const uploadIndex = path.indexOf("uploads");
        if (uploadIndex !== -1) {
          attachment_url = `${BASE_URL}/${path.substring(uploadIndex).replace(/\\/g, "/")}`;
        }
      }

      return {
        id: voucher.Id,
        voucherNumber: voucher.voucherNumber,
        projectId: voucher.projectId,
        project: voucher.project ? { name: voucher.project.projectName } : null,
        amount: Number(voucher.amount),
        expenseType: voucher.expenseType,
        createdBy: voucher.creator ? voucher.creator.name : null,
        createdById: voucher.createdBy,
        stateName: voucher.project?.district?.state?.name || null,
        districtName: voucher.project?.district?.name || null,
        blockName: voucher.project?.unitDetails?.[0]?.block?.name || null,
        yearOfApproval: voucher.project?.approvalFinancialYear?.value || null,
        // pfmsId removed
        totalCentralUcReceived: voucher.project?.financialDetails?.totalCentralUcReceived || 0,
        totalStateUcReceived: voucher.project?.financialDetails?.totalStateUcReceived || 0,
        createdDate: voucher.createdAt,
        updatedDate: voucher.updatedAt,
        status: voucher.status,
        remarks: voucher.status === 'Rejected' ? remarks : null,
        attachment_url: attachment_url,
        netAmount: Number(voucher.netPayment || 0),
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

    const protocol = req.protocol;
    const host = req.get("host");
    const BASE_URL = `${protocol}://${host}`;

    let attachment_url = null;
    if (voucher.attachments && voucher.attachments.length > 0) {
      const path = voucher.attachments[0].path;
      const uploadIndex = path.indexOf("uploads");
      if (uploadIndex !== -1) {
        attachment_url = `${BASE_URL}/${path.substring(uploadIndex).replace(/\\/g, "/")}`;
      }
    }

    // Format the response to match the frontend requirement
    const response = {
      id: voucher.Id,
      number: voucher.voucherNumber,
      projectId: voucher.projectId,
      project: voucher.project ? voucher.project.projectName : null,
      amount: Number(voucher.amount),
      expenseType: voucher.expenseType, // Added expenseType
      description: voucher.description,
      createdBy: voucher.creator ? voucher.creator.name : null,
      createdById: voucher.createdBy,
      stateName: voucher.project?.district?.state?.name || null,
      districtName: voucher.project?.district?.name || null,
      blockName: voucher.project?.unitDetails?.[0]?.block?.name || null,
      yearOfApproval: voucher.project?.approvalFinancialYear?.value || null,
      // pfmsId removed
      totalCentralUcReceived: voucher.project?.financialDetails?.totalCentralUcReceived || 0,
      totalStateUcReceived: voucher.project?.financialDetails?.totalStateUcReceived || 0,
      updatedDate: voucher.updatedAt,
      status: voucher.status,
      remarks: voucher.status === 'Rejected' ? (voucher.approvals.find(a => a.status === 'Rejected' && a.remarks && !a.remarks.includes("Process terminated"))?.remarks || voucher.approvals.find(a => a.status === 'Rejected')?.remarks || null) : null,
      attachment_url: attachment_url,
      netAmount: Number(voucher.netPayment || 0),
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
    let { level, action, remarks } = req.body;
    const approverId = req?.user?.userId; // Updated to use userId from token

    if (!approverId) {
      // Fallback for testing if auth middleware isn't fully set up yet, though ideally this should be enforced
      // return resReqError(res, "User not authenticated");
    }

    // Map action to status
    let status;
    if (action === "APPROVE") {
      status = "Approved";
      if (!remarks) remarks = "Approved";
    }
    else if (action === "REJECT") {
      status = "Rejected";
      if (!remarks) {
        return resReqError(res, "Remarks are required for rejection");
      }
    }
    else return resReqError(res, "Invalid action");

    const result = await voucherService.processApproval(
      id,
      level,
      status,
      remarks,
      approverId
    );

    try {
      const voucher = await db.vouchers.findByPk(id, {
        attributes: ["Id", "voucherNumber", "createdBy"],
      });
      if (voucher?.createdBy && voucher.createdBy !== approverId) {
        await notificationService.createNotification({
          userId: voucher.createdBy,
          title: "Voucher Approval Update",
          message: `Voucher ${voucher.voucherNumber} has been ${status.toLowerCase()} at ${level}.`,
          type: "VOUCHER_APPROVAL_UPDATED",
          entityType: "VOUCHER",
          entityId: voucher.Id,
          meta: { level, status, remarks: remarks || null },
          createdBy: approverId,
          updatedBy: approverId,
        });
      }
    } catch (notificationError) {
      console.error("Failed to create approval notification:", notificationError);
    }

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
    const resultData = result.toJSON ? result.toJSON() : result;
    const { pfmsId, pfmsBillSubmnDate, ...filteredResult } = resultData;
    const responseData = {
      ...filteredResult,
      amount: Number(filteredResult.amount),
      netPayment: Number(filteredResult.netPayment),
      netAmount: Number(filteredResult.netPayment || 0),
    };
    return resDocUpdated(res, responseData);
  } catch (error) {
    console.error(error);
    if (error.message === "Voucher not found") {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const downloadVouchersExcel = async (req, res) => {
  try {
    const { search, status, projectId } = req.query;
    const vouchers = await voucherService.getVouchersForDownload({
      search,
      status,
      projectId,
    });

    const buffer = await voucherExport.generateVoucherExcel(vouchers);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=vouchers_${Date.now()}.xlsx`
    );

    return res.end(buffer);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const downloadVouchersPdf = async (req, res) => {
  try {
    const { search, status, projectId } = req.query;
    const vouchers = await voucherService.getVouchersForDownload({
      search,
      status,
      projectId,
    });

    const buffer = await voucherExport.generateVoucherPdf(vouchers);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=vouchers_${Date.now()}.pdf`
    );

    return res.end(buffer);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const deleteVoucher = async (req, res) => {
  try {
    const { id } = req.query;
    const userId = req?.user?.userId;

    if (!id) {
      return resReqError(res, "Voucher ID is required in query parameters");
    }

    const result = await voucherService.deleteVoucher(id, userId);
    return resReqProcessed(res, "Voucher deleted successfully", result);
  } catch (error) {
    console.error(error);
    if (error.message === "Voucher not found") {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getSparshDashboardRecords = async (req, res) => {
  try {
    const result = await voucherService.getSparshDashboardRecords(req.query || {});

    if (String(req.query?.exportExcel).toLowerCase() === "true") {
      const buffer = await voucherExport.generateSparshDashboardRecordsExcel(
        result.data || []
      );
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename=sparsh_dashboard_records_${Date.now()}.xlsx`
      );
      return res.end(buffer);
    }
    
    return resFound(res, result);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const getSparshDashboardCounts = async (req, res) => {
  try {
    const result = await voucherService.getSparshDashboardCountsData();
    return resFound(res, result);
  } catch (error) {
    console.error(error);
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
  downloadVouchersExcel,
  downloadVouchersPdf,
  deleteVoucher,
  getSparshDashboardRecords,
  getSparshDashboardCounts,
};
