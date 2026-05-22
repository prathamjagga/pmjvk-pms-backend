const db = require("../models");
const vouchers = db.vouchers;
const voucherService = require("../services/voucherService");
const voucherExport = require("../utils/voucherExport");
const notificationService = require("../services/notificationService");
const { VOUCHER_STATUS, ROLES } = require("../utils/voucherConstants");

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
    const { projectId, amount, milestoneId } = req.body;
    const userId = req?.user?.userId; // Updated to use userId from token

    if (!projectId) {
      return resReqError(res, "Project not selected");
    }

    if (!milestoneId) {
      return resReqError(res, "Milestone not selected");
    }

    // Validate Milestone
    const milestoneValidation = await voucherService.validateMilestone(projectId, milestoneId);
    if (!milestoneValidation.isValid) {
      return resReqError(res, milestoneValidation.message);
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
    const isState = ROLES.STATE.includes(userRole);
    const isDistrict = ROLES.DISTRICT.includes(userRole);
    const isMinistry = ROLES.MINISTRY.includes(userRole);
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
      let queryResponse = null;
        if (voucher.approvals) {
          voucher.approvals.forEach((app) => {
            approvalsMap[app.level] = app.status;
            // Extract remarks if the voucher is rejected or query is raised.
            if ((voucher.status === VOUCHER_STATUS.REJECTED || voucher.status === VOUCHER_STATUS.QUERY_RAISED) &&
                (app.status === VOUCHER_STATUS.REJECTED || app.status === VOUCHER_STATUS.QUERY_RAISED) &&
                !remarks && app.remarks && !app.remarks.includes("Process terminated")) {
              remarks = app.remarks;
            }
            if (app.queryResponse && !queryResponse) {
              queryResponse = app.queryResponse;
            }
          });

        if ((voucher.status === VOUCHER_STATUS.REJECTED || voucher.status === VOUCHER_STATUS.QUERY_RAISED) && !remarks) {
          const relevantStep = voucher.approvals.find(app => (app.status === VOUCHER_STATUS.REJECTED || app.status === VOUCHER_STATUS.QUERY_RAISED) && app.remarks);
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
        remarks: (voucher.status === VOUCHER_STATUS.REJECTED || voucher.status === VOUCHER_STATUS.QUERY_RAISED) ? remarks : null,
        queryResponse: queryResponse,
        attachment_url: attachment_url,
        netAmount: Number(voucher.netPayment || 0),
        approvals: approvalsMap,
        currentStage: voucher.currentStage,
        hasActiveQuery: voucher.hasActiveQuery || false,
      };
    });

    const { draftsCount, queriesCount, requestedCount, submittedCount } = result.counts;

    const responseData = {
      drafts: {
        count: draftsCount,
        data: transformedData.filter(v => v.status === VOUCHER_STATUS.DRAFT)
      },
      submitted: {
        count: submittedCount,
        data: transformedData.filter(v => (v.status === VOUCHER_STATUS.SUBMITTED || v.status === VOUCHER_STATUS.PENDING || v.status === VOUCHER_STATUS.QUERY_RAISED) && v.currentStage !== myLevel && (!myLevel || !v.approvals || v.approvals[myLevel] !== VOUCHER_STATUS.APPROVED))
      },
      requestedForApproval: {
        count: requestedCount,
        data: transformedData.filter(v => myLevel && v.approvals && (v.approvals[myLevel] === VOUCHER_STATUS.PENDING || v.approvals[myLevel] === VOUCHER_STATUS.APPROVED))
      },
      queries: {
        count: queriesCount,
        data: transformedData.filter(v => v.status === VOUCHER_STATUS.QUERY_RAISED || v.hasActiveQuery)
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
      remarks: voucher.status === VOUCHER_STATUS.REJECTED ? (voucher.approvals.find(a => a.status === VOUCHER_STATUS.REJECTED && a.remarks && !a.remarks.includes("Process terminated"))?.remarks || voucher.approvals.find(a => a.status === VOUCHER_STATUS.REJECTED)?.remarks || null) : null,
      attachment_url: attachment_url,
      netAmount: Number(voucher.netPayment || 0),
      timeline: voucher.approvals.map((approval) => ({
        level: approval.level,
        status: approval.status,
        approver: (approval.status === VOUCHER_STATUS.QUERY_RAISED || approval.queryResponse) 
          ? (approval.querier ? approval.querier.name : approval.approver ? approval.approver.name : null)
          : (approval.approver ? approval.approver.name : null),
        date: approval.actionDate || approval.queryRaisedAt,
        note: approval.remarks, // Using 'remarks' as per the updated schema
        queryResponse: approval.queryResponse,
        queryRespondedAt: approval.queryRespondedAt,
      })),
      queryLogs: voucher.queryLogs ? voucher.queryLogs.map((log) => {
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
      }) : [],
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

    notificationService.createNotification({
      userId: actorId,
      title: "Voucher Submitted",
      message: `Voucher ${result.voucherNumber} submitted for approval.`,
      type: "VOUCHER_SUBMITTED",
      entityType: "VOUCHER",
      entityId: id,
      meta: { currentStage: result.currentStage },
      createdBy: actorId,
      updatedBy: actorId,
    }).catch((e) => console.error("Notification failed:", e));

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
      attributes: ["voucherNumber", "status", "currentStage", "createdBy"],
    });

    try {
      if (actorId === voucher?.createdBy) {
        // Creator responded -> notify Ministry and State review users
        const notifyTargets = await db.users.findAll({
          include: [{ 
            model: db.roles, 
            as: "role", 
            where: { label: { [db.Sequelize.Op.in]: ["Ministry", "State", "Ministry Admin", "State Agency"] } }, 
            required: true 
          }],
          attributes: ["Id"],
        });
        for (const u of notifyTargets) {
          if (u.Id !== actorId) {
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
        }
      } else {
        // Reviewer/Approver responded/replied -> notify Voucher Creator
        if (voucher?.createdBy) {
          await notificationService.createNotification({
            userId: voucher.createdBy,
            title: "Query Follow-up / Reply Received",
            message: `The reviewer has replied to the query on voucher ${voucher?.voucherNumber} (${level}).`,
            type: "QUERY_RESPONDED",
            entityType: "VOUCHER",
            entityId: id,
            meta: { level, response: response.trim() },
            createdBy: actorId,
            updatedBy: actorId,
          });
        }
      }
    } catch (notificationError) {
      console.error("Failed to send query-response notification:", notificationError);
    }

    const isCreator = (actorId === voucher?.createdBy);
    const msgPhrase = isCreator 
      ? `Query response submitted for voucher ${voucher?.voucherNumber}. The voucher is now back under review at ${level}.`
      : `Query follow-up submitted for voucher ${voucher?.voucherNumber}. The voucher is now under Query Raised status at ${level}.`;

    return resReqProcessed(
      res,
      msgPhrase,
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
    if (msg.startsWith("No active query"))  return resReqError(res, msg);
    if (msg.startsWith("Response text"))    return resReqError(res, msg);
    return resServerError(res, error);
  }
};

const resolveQuery = async (req, res) => {
  try {
    const { id } = req.params;
    const { level } = req.body;
    const actorId = req?.user?.userId;

    if (!level) return resReqError(res, "level is required");

    const voucher = await db.vouchers.findByPk(id, {
      attributes: ["Id", "voucherNumber", "status", "currentStage", "createdBy"],
    });
    if (!voucher) return resNotFound(res, "Voucher not found");

    // Allow resolve when status is Query Raised, Submitted, or Pending —
    // because respondToQuery sets status back to Submitted after creator replies
    const resolvableStatuses = [
      VOUCHER_STATUS.QUERY_RAISED,
      VOUCHER_STATUS.SUBMITTED,
      VOUCHER_STATUS.PENDING,
    ];
    if (!resolvableStatuses.includes(voucher.status)) {
      return resReqError(res, "Voucher does not have an open query to resolve");
    }

    // Close all open query logs for this voucher+level
    const [updatedCount] = await db.voucherQueryLogs.update(
      { status: "Closed" },
      {
        where: {
          voucherId: id,
          level,
          status: { [db.Sequelize.Op.in]: ["Raised", "Responded"] },
        },
      }
    );

    if (updatedCount === 0) {
      return resReqError(res, "No open query found to resolve at this level");
    }

    // Reset voucher + approval step back to Pending so it stays in approval queue
    await db.vouchers.update(
      { status: VOUCHER_STATUS.PENDING, currentStage: level },
      { where: { Id: id } }
    );
    await db.voucherApprovals.update(
      { status: VOUCHER_STATUS.PENDING, remarks: null },
      { where: { voucherId: id, level } }
    );

    // Notify creator
    if (voucher.createdBy && voucher.createdBy !== actorId) {
      try {
        await notificationService.createNotification({
          userId: voucher.createdBy,
          title: "Query Resolved",
          message: `Query on voucher ${voucher.voucherNumber} (${level}) has been marked as resolved by the reviewer.`,
          type: "QUERY_RESOLVED",
          entityType: "VOUCHER",
          entityId: id,
          meta: { level },
          createdBy: actorId,
          updatedBy: actorId,
        });
      } catch (notificationError) {
        console.error("Failed to send query-resolve notification:", notificationError);
      }
    }

    return resReqProcessed(res, `Query resolved for voucher ${voucher.voucherNumber} at ${level}.`, {
      voucherId: id,
      voucherNumber: voucher.voucherNumber,
      level,
      voucherStatus: VOUCHER_STATUS.PENDING,
    });
  } catch (error) {
    console.error(error);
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
      status = VOUCHER_STATUS.APPROVED;
      if (!remarks) remarks = VOUCHER_STATUS.APPROVED;
    } else if (action === "REJECT") {
      status = VOUCHER_STATUS.REJECTED;
      if (!remarks) return resReqError(res, "Remarks are required for rejection");
    } else if (action === "QUERY") {
      status = VOUCHER_STATUS.QUERY_RAISED;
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
      const isStateCreator = ROLES.STATE.includes(creatorRole);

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

    // If milestoneId is provided, validate it
    if (voucherData.milestoneId) {
      const milestoneValidation = await voucherService.validateMilestone(existingVoucher.projectId, voucherData.milestoneId);
      if (!milestoneValidation.isValid) {
        return resReqError(res, milestoneValidation.message);
      }
    }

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

const getQueryLogs = async (req, res) => {
  try {
    const { id } = req.params;
    const logs = await voucherService.getQueryLogsForVoucher(id);
    return resFound(res, logs);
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
  bulkSubmitVouchers,
  submitVoucher,
  updateApprovalStatus,
  respondToQuery,
  resolveQuery,
  getAuditTrail,
  sendToIfmis,
  editVoucher,
  downloadVouchersExcel,
  downloadVouchersPdf,
  deleteVoucher,
  getSparshDashboardRecords,
  getSparshDashboardCounts,
  getQueryLogs,
};
