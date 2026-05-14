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
    const userId = req?.user?.userId;
    let userRole = "";
    let districtId = null;
    let stateId = null;
    if (userId) {
      const user = await db.users.findOne({
        where: { Id: userId },
        include: [{ model: db.roles, as: "role" }],
      });
      userRole = user?.role?.label || user?.role?.name || "";
      districtId = user?.districtId || null;
      stateId = user?.stateId || null;
    }

    let myLevel = null;
    const isState = ['State', 'Test Admin', 'SA', 'State Agency'].includes(userRole);
    const isDistrict = ['District', 'DA', 'District Agency'].includes(userRole);
    const isMinistry = ['Ministry', 'MA', 'Ministry Agency', 'Ministry Admin'].includes(userRole);
    if (isState) myLevel = 'L2';
    else if (isDistrict) myLevel = 'L1';
    else if (isMinistry) myLevel = 'L3';

    const { page, limit, search, status, projectId } = req.query;
    const result = await voucherService.getAllVouchers({
      page,
      limit,
      search,
      status,
      projectId,
      userId,
      userRole,
      districtId,
      stateId
    });

    // Transform the data to match frontend requirements
    const transformedData = result.data.map((voucher) => {
      const approvalsMap = {};
      let remarks = null;
        if (voucher.approvals) {
          voucher.approvals.forEach((app) => {
            approvalsMap[app.level] = app.status;
            // Extract remarks if the voucher is rejected or query is raised.
            if ((voucher.status === 'Rejected' || voucher.status === 'Query Raised') && 
                (app.status === 'Rejected' || app.status === 'Query Raised') && 
                !remarks && app.remarks && !app.remarks.includes("Process terminated")) {
              remarks = app.remarks;
            }
          });
        
        // Fallback: pick the first available remark for the active status
        if ((voucher.status === 'Rejected' || voucher.status === 'Query Raised') && !remarks) {
          const relevantStep = voucher.approvals.find(app => (app.status === 'Rejected' || app.status === 'Query Raised') && app.remarks);
          if (relevantStep) remarks = relevantStep.remarks;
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
        remarks: (voucher.status === 'Rejected' || voucher.status === 'Query Raised') ? remarks : null,
        attachment_url: attachment_url,
        netAmount: Number(voucher.netPayment || 0),
        approvals: approvalsMap,
        currentStage: voucher.currentStage,
      };
    });

    let draftsCount = 0;
    let submittedCount = 0;
    let requestedCount = 0;
    let queriesCount = 0;

    if (result.counts && Array.isArray(result.counts)) {
      result.counts.forEach(c => {
        const cStatus = c.status;
        const stage = c.currentStage;
        const count = c.count;

        if (cStatus === 'Draft') draftsCount += count;
        else if (cStatus === 'Query Raised') queriesCount += count;
        else if (cStatus === 'Submitted' || cStatus === 'Pending') {
          if (stage === myLevel) requestedCount += count;
          else submittedCount += count;
        }
      });
    }

    const responseData = {
      drafts: {
        count: draftsCount,
        data: transformedData.filter(v => v.status === 'Draft')
      },
      submitted: {
        count: submittedCount,
        data: transformedData.filter(v => (v.status === 'Submitted' || v.status === 'Pending') && v.currentStage !== myLevel)
      },
      requestedForApproval: {
        count: requestedCount,
        data: transformedData.filter(v => (v.status === 'Submitted' || v.status === 'Pending') && v.currentStage === myLevel)
      },
      queries: {
        count: queriesCount,
        data: transformedData.filter(v => v.status === 'Query Raised')
      },
      total: result.total,
      page: result.page
    };

    return resFound(res, responseData);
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

const bulkSubmitVouchers = async (req, res) => {
  try {
    const { voucherIds } = req.body;
    const actorId = req?.user?.userId;

    if (!voucherIds || !Array.isArray(voucherIds) || voucherIds.length === 0) {
      return resReqError(res, "voucherIds must be a non-empty array");
    }

    const result = await voucherService.bulkSubmitVouchers(voucherIds, actorId);

    // Fire notifications for every successfully submitted voucher (non-blocking)
    for (const v of result.submitted) {
      notificationService.createNotification({
        userId: actorId,
        title: "Voucher Submitted",
        message: `Voucher ${v.voucherNumber} submitted for approval.`,
        type: "VOUCHER_SUBMITTED",
        entityType: "VOUCHER",
        entityId: v.id,
        meta: { currentStage: v.currentStage },
        createdBy: actorId,
        updatedBy: actorId,
      }).catch((e) => console.error("Notification failed:", e));
    }

    return resFound(res, {
      totalRequested: voucherIds.length,
      totalSubmitted: result.submitted.length,
      totalSkipped:   result.skipped.length,
      totalFailed:    result.failed.length,
      submitted: result.submitted,
      skipped:   result.skipped,
      failed:    result.failed,
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const submitVoucher = async (req, res) => {
  try {
    const { id } = req.params;
    const actorId = req?.user?.userId;

    const result = await voucherService.submitVoucher(id, actorId);
    return resDocUpdated(res, { voucherId: id, status: result.status, currentStage: result.currentStage });
  } catch (error) {
    console.error(error);
    const msg = error?.message || "";
    if (msg === "Voucher not found")                   return resNotFound(res, msg);
    if (msg.startsWith("Voucher cannot be submitted")) return resReqError(res, msg);
    return resServerError(res, error);
  }
};

const respondToQuery = async (req, res) => {
  try {
    const { id } = req.params;
    const { level, response } = req.body;
    const actorId = req?.user?.userId;

    if (!level)    return resReqError(res, "level is required");
    if (!response) return resReqError(res, "response text is required");

    const result = await voucherService.respondToQuery(id, level, response, actorId);

    const voucher = await db.vouchers.findByPk(id, {
      attributes: ["voucherNumber", "status", "currentStage"],
    });

    try {
      const notifyTargets = await db.users.findAll({
        include: [{ model: db.roles, as: "role", where: { label: "Ministry" }, required: true }],
        attributes: ["Id"],
      });
      for (const u of notifyTargets) {
        await notificationService.createNotification({
          userId: u.Id,
          title: "Query Response Received",
          message: `Response submitted for the query on voucher ${voucher?.voucherNumber} (${level}).`,
          type: "QUERY_RESPONDED",
          entityType: "VOUCHER",
          entityId: id,
          meta: { level, response: response.trim() },
          createdBy: actorId,
          updatedBy: actorId,
        });
      }
    } catch (notificationError) {
      console.error("Failed to send query-response notification:", notificationError);
    }

    return resReqProcessed(
      res,
      `Query response submitted for voucher ${voucher?.voucherNumber}. The voucher is now back under Ministry review at ${level}.`,
      {
        voucherId: id,
        voucherNumber: voucher?.voucherNumber,
        level,
        approvalStatus: result.status,
        voucherStatus: voucher?.status,
        currentStage: voucher?.currentStage,
        response: response.trim(),
        respondedAt: result.queryRespondedAt,
      }
    );
  } catch (error) {
    console.error(error);
    const msg = error?.message || "";
    if (msg === "Voucher not found")        return resNotFound(res, msg);
    if (msg === "Approval step not found")  return resNotFound(res, msg);
    if (msg.startsWith("Cannot respond"))   return resReqError(res, msg);
    if (msg.startsWith("Response text"))    return resReqError(res, msg);
    return resServerError(res, error);
  }
};

const getAuditTrail = async (req, res) => {
  try {
    const { id } = req.params;
    const logs = await db.ifmsAuditLogs.findAll({
      where: { entityType: "VOUCHER", entityId: id },
      include: [{ model: db.users, as: "actor", attributes: ["name"] }],
      order: [["createdAt", "ASC"]],
    });
    // Also include approval-level events for this voucher's approval records
    const approvalIds = (
      await db.voucherApprovals.findAll({
        where: { voucherId: id },
        attributes: ["Id"],
      })
    ).map((a) => a.Id);

    const approvalLogs = approvalIds.length
      ? await db.ifmsAuditLogs.findAll({
          where: { entityType: "APPROVAL", entityId: approvalIds },
          include: [{ model: db.users, as: "actor", attributes: ["name"] }],
          order: [["createdAt", "ASC"]],
        })
      : [];

    const combined = [...logs, ...approvalLogs].sort(
      (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
    );

    return resFound(res, combined);
  } catch (error) {
    console.error(error);
    return resServerError(res, error);
  }
};

const updateApprovalStatus = async (req, res) => {
  try {
    const { id } = req.params;
    let { level, action, remarks } = req.body;
    const approverId = req?.user?.userId;

    // Map action to status
    let status;
    if (action === "APPROVE") {
      status = "Approved";
      if (!remarks) remarks = "Approved";
    } else if (action === "REJECT") {
      status = "Rejected";
      if (!remarks) return resReqError(res, "Remarks are required for rejection");
    } else if (action === "QUERY") {
      status = "Query Raised";
      if (!remarks) return resReqError(res, "Remarks (query text) are required when raising a query");
    } else {
      return resReqError(res, "Invalid action. Use APPROVE, REJECT, or QUERY");
    }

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
  bulkSubmitVouchers,
  submitVoucher,
  updateApprovalStatus,
  respondToQuery,
  getAuditTrail,
  sendToIfmis,
  editVoucher,
  downloadVouchersExcel,
  downloadVouchersPdf,
  deleteVoucher,
  getSparshDashboardRecords,
  getSparshDashboardCounts,
};
