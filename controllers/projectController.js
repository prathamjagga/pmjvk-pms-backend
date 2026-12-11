const crypto = require("crypto");
const projectService = require("../services/projectService");
const db = require("../models");
const redisService = require("../utils/redisService");

const {
  resServerError,
  resDocCreated,
  resDocUpdated,
  resFound,
  resNotFound,
  resReqError,
  resPaginationDoc,
} = require("../utils/response");

const resolveActorId = (req) => req?.user?.userId || req?.user?.id || null;

const sendExportResponse = (res, result) => {
  res.setHeader("Content-Type", result.contentType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${result.fileName}"`
  );
  return res.send(result.buffer);
};

const hasQueryValue = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

/** Export paginates only when the request sends page, size, or limit. */
const resolveListPagination = (query = {}) => {
  const followsPagination =
    hasQueryValue(query.page) ||
    hasQueryValue(query.size) ||
    hasQueryValue(query.limit);
  const page = hasQueryValue(query.page) ? query.page : 1;
  const limit = hasQueryValue(query.limit)
    ? query.limit
    : hasQueryValue(query.size)
      ? query.size
      : 100;
  return { page, limit, followsPagination };
};

const handleProjectValidationError = (res, error) => {
  if (error.validationErrors) {
    return res.status(400).json({
      statusCode: "400",
      statusMessage: error.message,
      data: error.validationErrors,
    });
  }
  return resReqError(res, error.message);
};

const getAllProjects = async (req, res) => {
  try {
    const { include, page = 1, limit = 50 } = req.query;
    const result = await projectService.getAllProjects(include, page, limit);
    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getProjectList = async (req, res) => {
  try {
    const {
      search = "",
      page = 1,
      limit = 100,
      onlyIncludeEligibleAmtProjects = "false",
      stateName,
      stateId,
      districtId,
      billDate,
      amount,
      bypassCache = "false",
      fieldOfficerAssigned,
      includeProjectAssignments = "false",
      stateOfficerAssigned,
      districtOfficerAssigned,
      roleBasedListing = "false",
    } = req.query;
    const actorId = resolveActorId(req);
    const projects = await projectService.getProjectList(
      search,
      page,
      limit,
      onlyIncludeEligibleAmtProjects,
      stateName,
      stateId,
      districtId,
      billDate,
      amount,
      bypassCache,
      fieldOfficerAssigned,
      includeProjectAssignments,
      stateOfficerAssigned,
      districtOfficerAssigned,
      roleBasedListing,
      actorId
    );
    return resFound(res, projects);
  } catch (error) {
    return resServerError(res, error);
  }
};

// A full list-by-role export takes several seconds and a lot of memory, and users often
// click again while it runs. Identical requests share one run, and the file is kept in
// Redis for a few minutes. The key sits under pms:project:listbyrole:*, so any project
// change that clears the list cache clears these too.
const LIST_BY_ROLE_EXPORT_TTL_SECONDS = 300;
const listByRoleExportsInFlight = new Map();

const getListByRoleExportCacheKey = (query, actorId) => {
  const params = Object.keys(query)
    .filter((key) => key !== "bypassCache")
    .sort()
    .map((key) => [key, query[key]]);
  const hash = crypto.createHash("sha1").update(JSON.stringify(params)).digest("hex");
  return `pms:project:listbyrole:export:${actorId || ""}:${hash}`;
};

const getCachedListByRoleExport = async (query, actorId, runExport) => {
  const cacheKey = getListByRoleExportCacheKey(query, actorId);
  const useCache = String(query.bypassCache).toLowerCase() !== "true";

  if (useCache) {
    const cached = await redisService.get(cacheKey);
    if (cached?.buffer) {
      return { ...cached, buffer: Buffer.from(cached.buffer, "base64") };
    }
  }

  if (listByRoleExportsInFlight.has(cacheKey)) {
    return listByRoleExportsInFlight.get(cacheKey);
  }

  const pending = (async () => {
    const result = await runExport();
    if (result?.isExport) {
      await redisService.set(
        cacheKey,
        { ...result, buffer: result.buffer.toString("base64") },
        LIST_BY_ROLE_EXPORT_TTL_SECONDS
      );
    }
    return result;
  })();
  listByRoleExportsInFlight.set(cacheKey, pending);
  try {
    return await pending;
  } finally {
    listByRoleExportsInFlight.delete(cacheKey);
  }
};

const getProjectListByRole = async (req, res) => {
  try {
    const listPagination = resolveListPagination(req.query);
    const {
      search = "",
      onlyIncludeEligibleAmtProjects = "false",
      stateName,
      stateId,
      districtId,
      cgoId,
      billDate,
      amount,
      bypassCache = "false",
      fieldOfficerAssigned,
      includeProjectAssignments = "false",
      stateOfficerAssigned,
      districtOfficerAssigned,
      cgoFieldOfficerAssigned,
      onlyIncludeGeoTagEligibleProjects,
      sectorId,
      projectId,
      minCost,
      maxCost,
      centralUcPending,
      stateUcPending,
      whetherGirlsCentric,
      isPmjvk,
      pqProjectTypeId,
      approvalYear,
      projectPhysicalStatus,
      hideActivePostSnaUcProjects,
      hideActiveUcReconciliationProjects,
      hideActiveTenderReconciliationProjects,
      hideActiveQprDropsProjects,
      hideActiveSparshBillsProjects,
      hideCgoProjects,
      hideNonCgoProjects,
      postSnaPage,
      isGreaterThan150CrProject,
      majorInitiativeTypeIds,
      majorInitiativeTypesIds,
      sortKey,
      sortOrder,
      export: exportFlag,
      exportFormat,
      onlySelectIds,
      fetchAllMatchingIds,
      ucPage,
    } = req.query;
    const roleBasedListing = "true";
    const actorId = resolveActorId(req);
    const runListByRole = () => projectService.getProjectListByRole(
      search,
      listPagination.page,
      listPagination.limit,
      onlyIncludeEligibleAmtProjects,
      stateName,
      stateId,
      districtId,
      cgoId,
      billDate,
      amount,
      bypassCache,
      fieldOfficerAssigned,
      includeProjectAssignments,
      stateOfficerAssigned,
      districtOfficerAssigned,
      cgoFieldOfficerAssigned,
      roleBasedListing,
      actorId,
      onlyIncludeGeoTagEligibleProjects,
      sectorId,
      projectId,
      minCost,
      maxCost,
      centralUcPending,
      stateUcPending,
      whetherGirlsCentric,
      isPmjvk,
      pqProjectTypeId,
      approvalYear,
      projectPhysicalStatus,
      sortKey,
      sortOrder,
      onlySelectIds,
      fetchAllMatchingIds,
      exportFlag,
      exportFormat,
      hideActivePostSnaUcProjects,
      hideActiveUcReconciliationProjects,
      hideActiveTenderReconciliationProjects,
      hideActiveQprDropsProjects,
      hideActiveSparshBillsProjects,
      hideCgoProjects,
      hideNonCgoProjects,
      postSnaPage,
      isGreaterThan150CrProject,
      majorInitiativeTypeIds || majorInitiativeTypesIds,
      ucPage,
      listPagination.followsPagination
    );
    const result = String(exportFlag).toLowerCase() === "true"
      ? await getCachedListByRoleExport(req.query, actorId, runListByRole)
      : await runListByRole();
    if (result?.isExport) {
      return sendExportResponse(res, result);
    }
    return resFound(res, result);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
}

const getUnitsListByRole = async (req, res) => {
  try {
    const listPagination = resolveListPagination(req.query);
    const {
      search = "",
      onlyIncludeEligibleAmtProjects = "false",
      stateName,
      stateId,
      districtId,
      cgoId,
      billDate,
      amount,
      bypassCache = "false",
      onlyIncludeGeoTagEligibleProjects,
      sectorId,
      projectId,
      minCost,
      maxCost,
      minUnitCost,
      maxUnitCost,
      centralUcPending,
      stateUcPending,
      whetherGirlsCentric,
      isPmjvk,
      isEligibleForGeotagging,
      isNigrani,
      isGeotagged,
      pqProjectTypeId,
      approvalYear,
      projectPhysicalStatus,
      sortKey,
      sortOrder,
      export: exportFlag,
      exportFormat,
      onlySelectIds,
      fetchAllMatchingIds,
      hideNonInfraProjects = "false",
      hideCgoUnits,
      hideNonCgoUnits,
      excludeUtUnits,
      excludeToBeDroppedUnits,
      bypassRoleScope,
      dmwoCostFilter,
    } = req.query;
    const shouldBypassRoleScope =
      bypassRoleScope === true ||
      bypassRoleScope === "true" ||
      bypassRoleScope === "1";
    const isCpoScoped = req.cpoDashboardScope?.isCPO === true;
    const roleBasedListing = shouldBypassRoleScope || isCpoScoped ? "false" : "true";
    const actorId = resolveActorId(req);
    const result = await projectService.getUnitsListByRole(
      search,
      listPagination.page,
      listPagination.limit,
      onlyIncludeEligibleAmtProjects,
      stateName,
      stateId,
      districtId,
      billDate,
      amount,
      bypassCache,
      roleBasedListing,
      actorId,
      onlyIncludeGeoTagEligibleProjects,
      sectorId,
      projectId,
      minCost,
      maxCost,
      minUnitCost,
      maxUnitCost,
      centralUcPending,
      stateUcPending,
      whetherGirlsCentric,
      isPmjvk,
      isEligibleForGeotagging,
      isNigrani,
      pqProjectTypeId,
      approvalYear,
      projectPhysicalStatus,
      sortKey,
      sortOrder,
      onlySelectIds,
      fetchAllMatchingIds,
      hideNonInfraProjects,
      exportFlag,
      exportFormat,
      cgoId,
      isGeotagged,
      listPagination.followsPagination,
      hideCgoUnits,
      hideNonCgoUnits,
      excludeUtUnits,
      excludeToBeDroppedUnits,
      isCpoScoped,
      dmwoCostFilter,
      req.cpoDashboardScope?.cpoProjectIds
    );
    if (result?.isExport) {
      return sendExportResponse(res, result);
    }
    return resFound(res, result);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const markUnmarkForGeotagging = async (req, res) => {
  try {
    const actorId = resolveActorId(req);
    const result = await projectService.markUnmarkForGeotagging(req.body || {}, actorId);
    return resFound(res, result);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const updateProjectMajorInitiativeTypes = async (req, res) => {
  try {
    const { id } = req.params;
    const { majorInitiativeTypeIds } = req.body || {};
    const result = await projectService.updateProjectMajorInitiativeTypes(
      id,
      majorInitiativeTypeIds
    );
    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 404) {
      return resNotFound(res, error.message);
    }
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getMarkUnmarkActivity = async (req, res) => {
  try {
    const { page = 1, limit = 10, action } = req.query;
    const result = await projectService.getMarkUnmarkActivity(page, limit, action);
    return resFound(res, result);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getGeotaggingEligibleUnitsSummary = async (req, res) => {
  try {
    const {
      search = "",
      onlyIncludeEligibleAmtProjects = "false",
      stateName,
      stateId,
      districtId,
      billDate,
      amount,
      onlyIncludeGeoTagEligibleProjects,
      sectorId,
      projectId,
      minCost,
      maxCost,
      minUnitCost,
      maxUnitCost,
      centralUcPending,
      stateUcPending,
      whetherGirlsCentric,
      isPmjvk,
      isEligibleForGeotagging,
      isNigrani,
      pqProjectTypeId,
      approvalYear,
      projectPhysicalStatus,
    } = req.query;
    const actorId = resolveActorId(req);
    const result = await projectService.getGeotaggingEligibleUnitsSummary(
      {
        search,
        onlyIncludeEligibleAmtProjects,
        stateName,
        stateId,
        districtId,
        billDate,
        amount,
        onlyIncludeGeoTagEligibleProjects,
        sectorId,
        projectId,
        minCost,
        maxCost,
        minUnitCost,
        maxUnitCost,
        centralUcPending,
        stateUcPending,
        whetherGirlsCentric,
        isPmjvk,
        isEligibleForGeotagging,
        isNigrani,
        pqProjectTypeId,
        approvalYear,
        projectPhysicalStatus,
      },
      actorId
    );
    return resFound(res, result);
  } catch (error) {
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getProjectListV2 = async (req, res) => {
  try {
    const {
      search = "",
      page = 1,
      limit = 100,
      stateId,
      districtId,
      createdByRole,
      sortKey,
      sortOrder,
      displayStatus,
    } = req.query;
    const userId = resolveActorId(req);
    const projects = await projectService.getProjectListV2(
      userId,
      search,
      page,
      limit,
      stateId,
      districtId,
      createdByRole,
      sortKey,
      sortOrder,
      displayStatus
    );
    return resFound(res, projects);
  } catch (error) {
    if (error.message === "User not found") {
      return resNotFound(res, error.message);
    }
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getProjectDisplayStatuses = async (req, res) => {
  try {
    const userId = resolveActorId(req);
    const displayStatuses = await projectService.getProjectDisplayStatusValues(userId);
    return resFound(res, displayStatuses);
  } catch (error) {
    if (error.message === "User not found") {
      return resNotFound(res, error.message);
    }
    return resServerError(res, error);
  }
};

const getProjectFinancialInfo = async (req, res) => {
  try {
    const { project_id } = req.query;
    if (!project_id) {
      return resReqError(res, "Project ID is required in query params");
    }

    const cacheKey = `pms:project:financial_info:${project_id}`;
    const cached = await redisService.get(cacheKey);
    if (cached) {
      return resFound(res, cached);
    }

    const project = await db.projects.findByPk(project_id, {
      include: [
        { model: db.projectFinancialDetails, as: 'financialDetails' },
        { model: db.sharingRatios, as: 'sharingRatio' },
        {
          model: db.districts,
          as: 'district',
          include: [{ model: db.states, as: 'state' }]
        },
        { model: db.financialYears, as: 'approvalFinancialYear' },
        {
          model: db.projectUnitDetails,
          as: 'unitDetails',
          include: [{ model: db.blocks, as: 'block' }]
        },
        { model: db.blocks, as: 'block' }
      ]
    });

    if (!project) {
      return resNotFound(res, "Project not found");
    }

    const finDetails = project.financialDetails || {};

    // DB stores share/cost/UC fields in Lakhs; total_billed_amount is in Rupees.
    // Convert everything to Rupees before computation.
    const LAKH = 100_000;
    const stateShareRs        = (finDetails.stateSupport            || 0) * LAKH;
    const centralShareRs      = (finDetails.centralSupport          || 0) * LAKH;
    const totalCostRs         = (finDetails.totalProjectCost        || 0) * LAKH;
    const totalCentralUcRs    = (finDetails.totalCentralUcReceived  || 0) * LAKH;
    const totalStateUcRs      = (finDetails.totalStateUcReceived    || 0) * LAKH;
    // total_billed_amount is the combined central+state gross billed total —
    // comparing that against centralShareRs (central-only) or stateShareRs
    // (state-only) double-counts the other side's share against this side's
    // ceiling. central_share_bill/state_share_bill are the actual per-side
    // splits (also plain Rupees, same as total_billed_amount). Likewise
    // held_amount is the bill's full gross held amount — held_amount_central
    // is its central-only slice (in Lakhs, needs the same *LAKH conversion).
    const centralShareBillRs  = finDetails.central_share_bill       || 0;  // already Rupees
    const stateShareBillRs    = finDetails.state_share_bill         || 0;  // already Rupees
    const heldAmountRs        = finDetails.held_amount_rupees       || (finDetails.held_amount || 0) * LAKH;
    const totalBilledAmount   = finDetails.total_billed_amount      || 0;  // already Rupees per DB comment

    // Remaining = Share − UC Received − Billed (all in Rupees)
    const centralRemainingFund = centralShareRs - totalCentralUcRs - centralShareBillRs;
    const stateRemainingFund   = stateShareRs   - totalStateUcRs   - stateShareBillRs;

    // Utilization — compute in Lakhs (same formula as project list in projectService.js)
    // to avoid unit-conversion bugs with held_amount_central.
    // Cap held_amount_central at held_amount (gross) to guard against DB corruption
    // where the central slice was stored larger than the combined total.
    const centralSupportLakhs = finDetails.centralSupport || 0;
    const ucLakhs             = finDetails.totalCentralUcReceived || 0;
    const billLakhs           = (finDetails.central_share_bill || 0) / LAKH;
    const heldCentralLakhs    = Math.min(
      finDetails.held_amount_central || 0,
      finDetails.held_amount         || 0,
    );
    const centralUtilizationPercentage = centralSupportLakhs > 0
      ? Math.min(100, ((ucLakhs + billLakhs + heldCentralLakhs) / centralSupportLakhs) * 100)
      : 0;
    const stateUtilizationPercentage = stateShareRs > 0
      ? Math.min(100, (totalStateUcRs / stateShareRs) * 100)
      : 0;

    // Extra fields
    const stateId = project.stateId || project.district?.stateId || project.district?.state?.Id || null;
    const stateName = project.district?.state?.name || null;
    const districtName = project.district?.name || null;
    const yearOfApproval = project.approvalFinancialYear?.value || null;
    const blockName = project.block?.name || project.unitDetails?.[0]?.block?.name || null;

    // Sharing Ratio logic
    let sharingRatioStr = null;
    if (project.sharingRatio) {
      sharingRatioStr = `${project.sharingRatio.central_share}:${project.sharingRatio.state_share}`;
    } else if (project.stateId) {
      const stateSR = await db.sharingRatios.findOne({
        where: { state_id: project.stateId }
      });
      if (stateSR) {
        sharingRatioStr = `${stateSR.central_share}:${stateSR.state_share}`;
      }
    }

    const data = {
      stateId,
      stateShare: stateShareRs,
      centralShare: centralShareRs,
      totalCost: totalCostRs,
      centralRemainingFund,
      centralUtilizationPercentage,
      stateRemainingFund,
      stateUtilizationPercentage,
      totalCentralUcReceived: totalCentralUcRs,
      totalStateUcReceived: totalStateUcRs,
      totalBilledAmount,
      heldAmount: heldAmountRs,
      stateName,
      districtName,
      yearOfApproval,
      blockName,
      sharingRatio: sharingRatioStr
    };

    await redisService.set(cacheKey, data, 60);
    return resFound(res, data);

  } catch (error) {
    return resServerError(res, error);
  }
};

const getIncompleteProjectsByState = async (req, res) => {
  try {
    const { stateId } = req.query;
    if (!stateId) {
      return resReqError(res, "stateId is required in query params");
    }

    const projects = await projectService.getIncompleteProjectsByStateId(stateId);
    
    return resFound(res, projects);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getProjectMilestones = async (req, res) => {
  try {
    const { projectId } = req.query;
    if (!projectId) {
      return resReqError(res, "projectId is required in query params");
    }

    const milestones = await db.projectMilestones.findAll({
      where: { projectId },
      include: [
        {
          model: db.attachments,
          as: "attachments",
          required: false,
          where: { entityType: "PROJECT_MILESTONE" },
        },
      ],
      order: [
        ["milestoneTargetDate", "ASC"],
        ["createdAt", "ASC"],
      ],
    });

    return resFound(res, milestones);
  } catch (error) {
    return resServerError(res, error);
  }
};

const saveProjectSection = async (req, res) => {
  try {
    const { id } = req.params;
    const { section } = req.query;

    if (!id) {
      return resReqError(res, "Project ID is required");
    }
    if (!section) {
      return resReqError(res, "section query parameter is required");
    }

    const userId = resolveActorId(req);
    const result = await projectService.saveProjectSection(
      id,
      section,
      req.body || {},
      userId
    );

    return resDocUpdated(res, result);
  } catch (error) {
    if (error.message === "Project not found") {
      return resNotFound(res, error.message);
    }
    if (
      error.message?.includes("not found") ||
      error.message?.includes("Invalid")
    ) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const createProjectDocument = async (req, res) => {
  try {
    const userId = resolveActorId(req);
    const created = await projectService.createProjectDocument(req.body || {}, userId);
    return resDocCreated(res, created);
  } catch (error) {
    if (error.message === "Project not found") {
      return resNotFound(res, error.message);
    }
    if (error.message?.includes("required") || error.message?.includes("Invalid")) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const initProject = async (req, res) => {
  try {
    const userId = resolveActorId(req);
    const created = await projectService.initProject(userId);
    return resDocCreated(res, created);
  } catch (error) {
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    return resServerError(res, error);
  }
};

const submitProject = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return resReqError(res, "Project ID is required");
    }

    const userId = resolveActorId(req);
    const result = await projectService.submitProject(
      id,
      userId,
      req.body?.remarks
    );
    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    if (error.statusCode === 404) {
      return resNotFound(res, error.message);
    }
    if (error.statusCode === 400) {
      return handleProjectValidationError(res, error);
    }
    return resServerError(res, error);
  }
};

const approveOrRejectProject = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return resReqError(res, "Project ID is required");
    }

    const userId = resolveActorId(req);
    const result = await projectService.approveOrRejectProject(
      id,
      req.body || {},
      userId
    );
    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    if (error.statusCode === 404) {
      return resNotFound(res, error.message);
    }
    if (error.statusCode === 400) {
      return handleProjectValidationError(res, error);
    }
    return resServerError(res, error);
  }
};

const sendForFinancialPlanning = async (req, res) => {
  try {
    const { id } = req.params;

    if (!id) {
      return resReqError(res, "Project ID is required");
    }

    const userId = resolveActorId(req);
    const result = await projectService.sendForFinancialPlanning(
      id,
      userId,
      req.body?.remarks
    );
    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    if (error.statusCode === 404) {
      return resNotFound(res, error.message);
    }
    if (error.statusCode === 400) {
      return handleProjectValidationError(res, error);
    }
    return resServerError(res, error);
  }
};

const saveFinancialPlanning = async (req, res) => {
  try {
    const userId = resolveActorId(req);
    const result = await projectService.saveFinancialPlanning(
      req.body || {},
      userId
    );
    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    if (error.statusCode === 404) {
      return resNotFound(res, error.message);
    }
    if (error.statusCode === 400) {
      return resReqError(res, error.message);
    }
    return resServerError(res, error);
  }
};

const submitProjectBatch = async (req, res) => {
  try {
    const userId = resolveActorId(req);
    const result = await projectService.submitProjectBatch(req.body || {}, userId);
    return resDocCreated(res, result);
  } catch (error) {
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    if (error.statusCode === 404) {
      return resNotFound(res, error.message);
    }
    if (error.statusCode === 400) {
      return handleProjectValidationError(res, error);
    }
    return resServerError(res, error);
  }
};

const getMilestoneList = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search = "",
      projectId,
      status,
      stateId,
      districtId,
    } = req.query;

    const result = await projectService.getMilestoneList({
      page,
      limit,
      search,
      projectId,
      status,
      stateId,
      districtId,
    });

    return resPaginationDoc(res, result.data, result.pagination);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getProjectDynamicFields = async (req, res) => {
  try {
    const { sectorId, projectTypeId, projectSubTypeId } = req.query;

    if (!sectorId) {
      return resReqError(res, "sectorId is required in query params");
    }
    if (!projectTypeId) {
      return resReqError(res, "projectTypeId is required in query params");
    }

    const fields = await projectService.getProjectDynamicFields(
      sectorId,
      projectTypeId,
      projectSubTypeId || null
    );

    return resFound(res, fields);
  } catch (error) {
    return resServerError(res, error);
  }
};


const assignFieldOfficer = async (req, res) => {
  try {
    const { projectIds, userId, remarks } = req.body || {};

    if (!Array.isArray(projectIds) || projectIds.length === 0 || !userId) {
      return resReqError(
        res,
        "projectIds (non-empty array) and userId are required"
      );
    }

    const actorId = resolveActorId(req);
    const result = await projectService.assignFieldOfficer({
      projectIds,
      userId,
      remarks,
      actorId,
    });

    return resDocCreated(res, result);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const assignOfficer = async (req, res) => {
  try {
    const { projectIds, userId, remarks, projectsToUnits = {} } = req.body || {};

    if (!userId) {
      return resReqError(res, "userId is required");
    }

    if (projectIds !== undefined && projectIds !== null && !Array.isArray(projectIds)) {
      return resReqError(res, "projectIds must be an array when provided");
    }

    if (
      projectsToUnits === null ||
      typeof projectsToUnits !== "object" ||
      Array.isArray(projectsToUnits)
    ) {
      return resReqError(res, "projectsToUnits must be an object");
    }

    const actorId = resolveActorId(req);
    const result = await projectService.assignOfficer({
      projectIds,
      userId,
      remarks,
      projectsToUnits,
      actorId,
    });

    return resDocCreated(res, result);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    if (error.statusCode === 403) {
      return res.status(403).json({
        status: "error",
        message: error.message,
      });
    }
    return resServerError(res, error);
  }
};

const removeOfficers = async (req, res) => {
  try {
    const { projectIds, userIds } = req.body || {};

    if (!Array.isArray(projectIds) || projectIds.length === 0) {
      return resReqError(res, "projectIds (non-empty array) is required");
    }

    if (!Array.isArray(userIds) || userIds.length === 0) {
      return resReqError(res, "userIds (non-empty array) is required");
    }

    const result = await projectService.removeOfficers({
      projectIds,
      userIds,
    });

    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const removeFieldOfficerAssignmentsForProject = async (req, res) => {
  try {
    const { projectId } = req.query;
    if (!projectId) {
      return resReqError(res, "projectId is required");
    }
    const result =
      await projectService.removeFieldOfficerAssignmentsForProject(projectId);
    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const removeFieldOfficerAssignmentsForUnit = async (req, res) => {
  try {
    const { unitId } = req.query;
    if (!unitId) {
      return resReqError(res, "unitId is required");
    }
    const result =
      await projectService.removeFieldOfficerAssignmentsForUnit(unitId);
    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const getAssignableUnitsForProject = async (req, res) => {
  try {
    const {
      projectId,
      fieldOfficerAssigned,
      cgoFieldOfficerAssigned,
      page = 1,
      size = 20,
      limit,
    } = req.query;
    if (!projectId) {
      return resReqError(res, "projectId is required");
    }
    const result = await projectService.getAssignableUnitsForProject(projectId, {
      fieldOfficerAssigned,
      cgoFieldOfficerAssigned,
      page,
      size,
      limit,
    });
    return resFound(res, result);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const getAssignedUnitsForUser = async (req, res) => {
  try {
    const { userId, page = 1, limit = 20 } = req.query;
    if (!userId) {
      return resReqError(res, "userId is required");
    }
    const result = await projectService.getAssignedUnitsForUser({
      userId,
      page,
      limit,
    });
    return resFound(res, result);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const editFieldOfficer = async (req, res) => {
  try {
    const { projectId, userId, remarks } = req.body || {};

    if (!projectId || !userId) {
      return resReqError(res, "projectId and userId are required");
    }

    const actorId = resolveActorId(req);
    const result = await projectService.editFieldOfficer({
      projectId,
      userId,
      remarks,
      actorId,
    });

    return resDocUpdated(res, result);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const getProjectAssignments = async (req, res) => {
  try {
    const { projectIds } = req.query;

    let ids = [];
    if (Array.isArray(projectIds)) {
      ids = projectIds;
    } else if (typeof projectIds === "string" && projectIds.trim()) {
      ids = projectIds.split(",").map((id) => id.trim()).filter(Boolean);
    }

    if (ids.length === 0) {
      return resReqError(res, "projectIds is required in query params");
    }

    const assignments = await projectService.getProjectAssignments(ids);
    return resFound(res, assignments);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};

const getAssignmentsForUser = async (req, res) => {
  try {
    const { userId, page = 1, size = 10 } = req.query || {};

    if (!userId) {
      return resReqError(res, "userId is required in query params");
    }

    const assignments = await projectService.getAssignmentsForUser({
      userId,
      page,
      size,
    });
    return resFound(res, assignments);
  } catch (error) {
    if (error.statusCode === 400) return resReqError(res, error.message);
    if (error.statusCode === 404) return resNotFound(res, error.message);
    return resServerError(res, error);
  }
};




const getProject = async (req, res) => {
  try {
    let id = req.query.unitId || req.query.projectId || req.params.id;

    if (!id) {
      return resReqError(res, "Project ID or Unit ID is required");
    }

    id = decodeURIComponent(id);

    const result = await projectService.getProjectById(id);

    if (!result) {
      return resNotFound(res, "Project not found");
    }

    // Helper to check if an attachment is an image, video, or audio file
    const isMediaFile = (att) => {
      if (!att) return false;
      const type = String(att.attachmentType || "").toLowerCase();
      const entityType = String(att.entityType || "").toLowerCase();
      const path = String(att.path || "").toLowerCase();
      const name = String(att.name || "").toLowerCase();

      // Explicitly reject PDF files
      if (name.endsWith(".pdf") || path.endsWith(".pdf")) {
        return false;
      }

      // Check explicit attachmentType values
      if (["image", "video", "audio"].includes(type)) return true;

      // Check legacy/entityType-based values
      if (
        entityType.includes("image") ||
        entityType.includes("video") ||
        entityType.includes("audio")
      ) {
        return true;
      }

      // Check if attachmentType is a known unit media attachment type
      const UNIT_MEDIA_ATTACHMENT_TYPES = [
        "PHOTO1",
        "PHOTO2",
        "UNIT_PHOTO",
        "image",
        "video",
        "audio"
      ];
      if (UNIT_MEDIA_ATTACHMENT_TYPES.some(t => t.toLowerCase() === type)) {
        return true;
      }

      // Fallback to extension check
      const mediaExtensions = 
        /\.(jpe?g|png|gif|bmp|webp|mp4|mov|avi|mkv|3gp|flv|wmv|mp3|wav|wma|ogg|aac|m4a)$/i;
      if (mediaExtensions.test(path) || mediaExtensions.test(name)) return true;

      return false;
    };

    // Filter project-level attachments
    if (result.attachments && Array.isArray(result.attachments)) {
      result.attachments = result.attachments.filter(isMediaFile);
    }

    // Filter matchedUnit attachments
    if (result.matchedUnit && result.matchedUnit.attachments && Array.isArray(result.matchedUnit.attachments)) {
      result.matchedUnit.attachments = result.matchedUnit.attachments.filter(isMediaFile);
    }

    // Filter unitDetails attachments
    if (result.unitDetails && Array.isArray(result.unitDetails)) {
      for (const unit of result.unitDetails) {
        if (unit.attachments && Array.isArray(unit.attachments)) {
          unit.attachments = unit.attachments.filter(isMediaFile);
        }
      }
    }

    // Filter projectMilestones attachments
    if (result.projectMilestones && Array.isArray(result.projectMilestones)) {
      for (const milestone of result.projectMilestones) {
        if (milestone.attachments && Array.isArray(milestone.attachments)) {
          milestone.attachments = milestone.attachments.filter(isMediaFile);
        }
      }
    }

    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};
const searchProjects = async (req, res) => {
  try {
    const {
      search,
      stateId,
      districtId,
      cgoId,
      sectorId,
      projectType,
      yearApproval,
      minUcPercentage,
      maxUcPercentage,
      hideActivePostSnaUcProjects,
      hideActiveUcReconciliationProjects,
      hideActiveTenderReconciliationProjects,
      hideActiveQprDropsProjects,
      hideActiveSparshBillsProjects,
      hideCgoProjects,
      excludeCgoProjects,
      isGreaterThan150CrProject,
      majorInitiativeTypeIds,
      majorInitiativeTypesIds,
      tenderPage,
      page = 1,
      size = 100,
    } = req.query;

    const trimmedSearch = search?.trim() || null;
    const hasUcFilter =
      minUcPercentage != null && String(minUcPercentage).trim() !== "";
    const shouldHideActivePostSnaUcProjects =
      hideActivePostSnaUcProjects === true ||
      hideActivePostSnaUcProjects === "true" ||
      hideActivePostSnaUcProjects === "1";
    const shouldHideActiveUcReconciliationProjects =
      hideActiveUcReconciliationProjects === true ||
      hideActiveUcReconciliationProjects === "true" ||
      hideActiveUcReconciliationProjects === "1";
    const shouldHideActiveTenderReconciliationProjects =
      hideActiveTenderReconciliationProjects === true ||
      hideActiveTenderReconciliationProjects === "true" ||
      hideActiveTenderReconciliationProjects === "1";
    const shouldHideActiveQprDropsProjects =
      hideActiveQprDropsProjects === true ||
      hideActiveQprDropsProjects === "true" ||
      hideActiveQprDropsProjects === "1";
    const shouldHideActiveSparshBillsProjects =
      hideActiveSparshBillsProjects === true ||
      hideActiveSparshBillsProjects === "true" ||
      hideActiveSparshBillsProjects === "1";
    const shouldExcludeCgoProjects =
      excludeCgoProjects === true ||
      excludeCgoProjects === "true" ||
      excludeCgoProjects === "1";
    const shouldHideCgoProjects =
      hideCgoProjects === true ||
      hideCgoProjects === "true" ||
      hideCgoProjects === "1";
    const shouldTenderPage =
      tenderPage === true || tenderPage === "true" || tenderPage === "1";

    if (!trimmedSearch && !hasUcFilter) {
      return resReqError(
        res,
        "search or minUcPercentage query param is required"
      );
    }

    const result = await projectService.searchProjects({
      search: trimmedSearch,
      stateId,
      districtId,
      cgoId,
      sectorId,
      projectType,
      yearApproval,
      minUcPercentage,
      maxUcPercentage,
      hideActivePostSnaUcProjects: shouldHideActivePostSnaUcProjects,
      hideActiveUcReconciliationProjects:
        shouldHideActiveUcReconciliationProjects,
      hideActiveTenderReconciliationProjects:
        shouldHideActiveTenderReconciliationProjects,
      hideActiveQprDropsProjects: shouldHideActiveQprDropsProjects,
      hideActiveSparshBillsProjects: shouldHideActiveSparshBillsProjects,
      hideCgoProjects: shouldHideCgoProjects,
      excludeCgoProjects: shouldExcludeCgoProjects,
      isGreaterThan150CrProject,
      majorInitiativeTypeIds: majorInitiativeTypeIds || majorInitiativeTypesIds,
      tenderPage: shouldTenderPage,
      page,
      size,
      actorId: req.user?.userId || null,
    });

    return resDocCreated(res, {
      total: result.pagination.total,
      results: result.results.map((project) => ({ project })),
      pagination: result.pagination,
    });
  } catch (error) {
    console.error(error);
    return resServerError(res, 'Server Error');
  }
};

const getProjectUnitAttachments = async (req, res) => {
  try {
    const Id = req.query.Id || req.query.id;
    const search =
      req.query.search ||
      req.query.q ||
      req.query.projectUniqueId ||
      req.query.projectName ||
      req.query.projectByName;
    const stateId = req.query.stateId;
    const unitCode = req.query.unitCode;
    const includeAllUnits =
      req.query.includeAllUnits ?? req.query.includedAllUnits;

    if (!Id && !search && !stateId) {
      return resReqError(
        res,
        "Id, or search (projectUniqueId or projectName), is required"
      );
    }

    const result = await projectService.searchProjectUnitAttachmentUsers({
      Id,
      search,
      stateId,
      unitCode,
      includeAllUnits,
    });
    if (result?.error === "MISSING_SEARCH_PARAMS") {
      return resReqError(
        res,
        "Id, or search (projectUniqueId or projectName), is required"
      );
    }

    if (!result) {
      return resNotFound(res, "Project not found");
    }

    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

const getUnitDetails = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) {
      return resReqError(res, "unit id is required");
    }

    const result = await projectService.getUnitDetailsById(id);
    if (!result) {
      return resNotFound(res, "Unit not found");
    }

    return resFound(res, result);
  } catch (error) {
    return resServerError(res, error);
  }
};

module.exports = {
  getAllProjects,
  saveProjectSection,
  createProjectDocument,
  initProject,
  submitProject,
  approveOrRejectProject,
  sendForFinancialPlanning,
  saveFinancialPlanning,
  submitProjectBatch,
  getProjectList,
  getProjectListV2,
  getProjectDisplayStatuses,
  getProjectDynamicFields,
  getProjectFinancialInfo,
  getIncompleteProjectsByState,
  getProjectMilestones,
  getMilestoneList,
  assignOfficer,
  removeOfficers,
  removeFieldOfficerAssignmentsForProject,
  removeFieldOfficerAssignmentsForUnit,
  getAssignableUnitsForProject,
  getAssignedUnitsForUser,
  assignFieldOfficer,
  editFieldOfficer,
  getProjectAssignments,
  getAssignmentsForUser,
  getProject,
  getProjectListByRole,
  getUnitsListByRole,
  markUnmarkForGeotagging,
  updateProjectMajorInitiativeTypes,
  getMarkUnmarkActivity,
  getGeotaggingEligibleUnitsSummary,
  getProjectUnitAttachments,
  getUnitDetails,
  searchProjects,
};
