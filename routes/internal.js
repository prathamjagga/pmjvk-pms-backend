"use strict";

const express = require("express");
const router = express.Router();
const db = require("../models");
const masterRoutes = require("./master");
const { NIGRANI_ATTACHMENT_ENTITY_TYPES } = require("../utils/nigraniMediaGate");
const { getGenericFileUpload } = require("../middlewares/uploadFiles");
const authMiddleware = require("../middlewares/authMiddleware");

// Middleware to verify the shared inter-service secret key
const verifyServiceKey = (req, res, next) => {
  const serviceKey = req.headers["x-service-key"];
  const expectedKey = process.env.PMS_SERVICE_KEY || "change-me-shared-secret";

  if (!serviceKey || serviceKey !== expectedKey) {
    return res.status(401).json({
      status: "error",
      message: "Unauthorized: Invalid or missing inter-service key",
    });
  }
  next();
};

// Log entries (API hits + DB before/after changes) from pmjvk-fms-ms, written to the same
// daily log file as pms-backend's own (logs/DD-MM-YYYY-logs.txt). Body: { entries: [...] }.
router.post("/logs", verifyServiceKey, (req, res) => {
  const entries = req.body?.entries;
  if (!Array.isArray(entries)) {
    return res.status(400).json({ status: "error", message: "entries must be an array" });
  }
  const { writeEntry } = require("../utils/dailyLog");
  for (const entry of entries.slice(0, 10000)) {
    if (entry && typeof entry === "object") writeEntry({ ...entry, service: entry.service || "fms" });
  }
  return res.status(200).json({ status: "ok", written: Math.min(entries.length, 10000) });
});

// Master data APIs (same handlers as /api/v1/pms/master/*).
// Auth is JWT or x-service-key (see master routes), so do not require the
// service key again here — that would reject a valid user token.
router.use("/master", masterRoutes);

const {
  Decimal,
  D,
  toNumber,
  toNumberOrNull,
  add,
  sub,
  max,
  gt,
  div,
  rupeesToLakhs,
} = require("../utils/decimalMath");

// Route: POST /api/internal/projects/batch
// Fetches batch of projects with district, state, block, unit, and financial details.
// Also attaches per-project UC share summary (lakhs), including cert vs billed splits:
// totalUcAgainstCenter/State, totalBillAmountAgainstCenter/State.
// unitCost is MAX(projectUnitDetails.unitCost) for that project.
router.post("/projects/batch", verifyServiceKey, async (req, res) => {
  try {
    const { projectIds } = req.body;
    if (!Array.isArray(projectIds) || projectIds.length === 0) {
      return res.status(200).json({ status: "success", data: [] });
    }

    const projects = await db.projects.findAll({
      where: {
        [db.Sequelize.Op.or]: [
          { Id: projectIds },
          { projectUniqueId: projectIds }
        ]
      },
      include: [
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
        },
        {
          model: db.cgos,
          as: "cgo",
          attributes: ["Id", "name"],
          required: false,
        },
        {
          model: db.sharingRatios,
          as: "sharingRatio",
        },
        {
          model: db.sectors,
          as: "sector",
          attributes: ["Id", "name"],
          required: false,
        },
        {
          model: db.districts,
          as: "district",
          attributes: ["Id", "name", "districtCode"],
          include: [{ model: db.states, as: "state", attributes: ["Id", "name"] }]
        },
        {
          model: db.projectSchemes,
          as: "projectScheme",
          attributes: ["Id", "name", "label"],
          required: false,
        },
        {
          model: db.financialYears,
          as: "approvalFinancialYear",
          attributes: ["Id", "value"]
        },
        {
          model: db.projectUnitDetails,
          as: "unitDetails",
          attributes: [
            "Id",
            "projectId",
            "blockId",
            "droppedUnit",
            "noOfUnitsCompleted",
            "noOfUnitsCompletedNotFunctional",
            "noOfUnitsFunctional",
          ],
          include: [
            { model: db.blocks, as: "block", attributes: ["Id", "name"] },
            {
              model: db.projectUnitOfficers,
              as: "officers",
              required: false,
              where: { isActive: true },
              attributes: ["Id", "officerId", "officerType", "isActive"]
            },
            {
              model: db.attachments,
              as: "attachments",
              required: false,
              where: {
                entityType: { [db.Sequelize.Op.in]: NIGRANI_ATTACHMENT_ENTITY_TYPES },
              },
              attributes: ["Id", "entityId", "entityType", "attachmentType", "path", "name", "createdAt"]
            },
            {
              model: db.userProjects,
              as: "userProjects",
              required: false,
              attributes: ["Id", "userId", "projectId", "status"]
            }
          ],
          separate: true
        }
      ]
    });

    const projectsJson = projects.map((p) => p.get({ plain: true }));

    const resolvedProjectIds = projectsJson.map((p) => p.Id);
    const projectService = require("../services/projectService");
    const [ucShareByProjectId, maxUnitCostRows] = await Promise.all([
      projectService.getUcShareSummariesByProjectId(resolvedProjectIds),
      resolvedProjectIds.length
        ? db.projectUnitDetails.findAll({
            attributes: [
              "projectId",
              [db.sequelize.literal('MAX(CAST("unitCost" AS NUMERIC))'), "unitCost"],
            ],
            where: { projectId: resolvedProjectIds },
            group: ["projectId"],
            raw: true,
          })
        : [],
    ]);

    const maxUnitCostByProjectId = new Map(
      maxUnitCostRows.map((row) => {
        return [row.projectId, toNumberOrNull(row.unitCost)];
      })
    );

    for (const project of projectsJson) {
      const summary = ucShareByProjectId.get(project.Id) || {
        totalShareAgainstCenter: 0,
        totalUtilizedAgainstCenter: 0,
        totalUcRemainingAgainstCenter: 0,
        totalShareAgainstState: 0,
        totalUtilizedAgainstState: 0,
        totalUcRemainingAgainstState: 0,
        totalUcAgainstCenter: 0,
        totalUcAgainstState: 0,
        totalBillAmountAgainstCenter: 0,
        totalBillAmountAgainstState: 0,
        effectiveUnits: 0,
      };
      Object.assign(project, {
        totalShareAgainstCenter: summary.totalShareAgainstCenter,
        totalUtilizedAgainstCenter: summary.totalUtilizedAgainstCenter,
        totalUcRemainingAgainstCenter: summary.totalUcRemainingAgainstCenter,
        totalShareAgainstState: summary.totalShareAgainstState,
        totalUtilizedAgainstState: summary.totalUtilizedAgainstState,
        totalUcRemainingAgainstState: summary.totalUcRemainingAgainstState,
        // Cert UC vs billed (PMJVK + PFMS) split — same as list-by-role (lakhs)
        totalUcAgainstCenter: summary.totalUcAgainstCenter,
        totalUcAgainstState: summary.totalUcAgainstState,
        totalBillAmountAgainstCenter: summary.totalBillAmountAgainstCenter,
        totalBillAmountAgainstState: summary.totalBillAmountAgainstState,
        effectiveUnits: summary.effectiveUnits,
        unitCost: maxUnitCostByProjectId.get(project.Id) ?? null,
      });
    }

    return res.status(200).json({
      status: "success",
      data: projectsJson,
    });
  } catch (error) {
    console.error("Internal API /projects/batch Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during batch projects fetch",
    });
  }
});

// Route: PUT /api/internal/projects/updateUc
// Body: [{ projectId, stateUcSubmitted, centralUcSubmitted }, ...]
// All amounts are in lakhs — no rupees conversion.
// Validates submitted UC against remaining (same logic as /projects/batch), then
// increments projectFinancialDetails + first msdp_uc_certificate row in one transaction.
router.put("/projects/updateUc", verifyServiceKey, async (req, res) => {
  let transaction;
  try {
    const items = Array.isArray(req.body) ? req.body : null;
    if (!items || items.length === 0) {
      return res.status(400).json({
        status: "error",
        statusMessage: "Body must be a non-empty array of UC update items",
      });
    }

    const normalized = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i] || {};
      const projectId = item.projectId != null ? String(item.projectId).trim() : "";
      const centralUcSubmitted = toNumber(item.centralUcSubmitted);
      const stateUcSubmitted = toNumber(item.stateUcSubmitted);

      if (!projectId) {
        return res.status(400).json({
          status: "error",
          statusMessage: `Item at index ${i}: projectId is required`,
        });
      }
      if (!Number.isFinite(centralUcSubmitted) || centralUcSubmitted < 0) {
        return res.status(400).json({
          status: "error",
          statusMessage: `Item at index ${i}: centralUcSubmitted must be a non-negative number`,
        });
      }
      if (!Number.isFinite(stateUcSubmitted) || stateUcSubmitted < 0) {
        return res.status(400).json({
          status: "error",
          statusMessage: `Item at index ${i}: stateUcSubmitted must be a non-negative number`,
        });
      }

      normalized.push({ projectId, centralUcSubmitted, stateUcSubmitted });
    }

    const inputIds = [...new Set(normalized.map((n) => n.projectId))];
    const projects = await db.projects.findAll({
      where: {
        [db.Sequelize.Op.or]: [
          { Id: inputIds },
          { projectUniqueId: inputIds },
        ],
      },
      attributes: ["Id", "projectUniqueId"],
    });

    const idByInput = new Map();
    for (const project of projects) {
      idByInput.set(project.Id, project.Id);
      if (project.projectUniqueId) {
        idByInput.set(project.projectUniqueId, project.Id);
      }
    }

    const missingInputs = inputIds.filter((id) => !idByInput.has(id));
    if (missingInputs.length) {
      return res.status(404).json({
        status: "error",
        statusMessage: `Project(s) not found: ${missingInputs.join(", ")}`,
      });
    }

    // Aggregate duplicate project entries so remaining-UC is checked once per project.
    const aggregatedByProjectId = new Map();
    for (const item of normalized) {
      const resolvedId = idByInput.get(item.projectId);
      const existing = aggregatedByProjectId.get(resolvedId) || {
        projectId: resolvedId,
        centralUcSubmitted: 0,
        stateUcSubmitted: 0,
      };
      existing.centralUcSubmitted = toNumber(add(existing.centralUcSubmitted, item.centralUcSubmitted));
      existing.stateUcSubmitted = toNumber(add(existing.stateUcSubmitted, item.stateUcSubmitted));
      aggregatedByProjectId.set(resolvedId, existing);
    }

    const resolvedIds = [...aggregatedByProjectId.keys()];
    const projectService = require("../services/projectService");
    const ucShareByProjectId = await projectService.getUcShareSummariesByProjectId(
      resolvedIds
    );

    for (const update of aggregatedByProjectId.values()) {
      const summary = ucShareByProjectId.get(update.projectId) || {
        totalUcRemainingAgainstCenter: 0,
        totalUcRemainingAgainstState: 0,
      };
      const remainingCentral = D(summary.totalUcRemainingAgainstCenter);
      const remainingState = D(summary.totalUcRemainingAgainstState);

      if (gt(update.centralUcSubmitted, remainingCentral)) {
        return res.status(400).json({
          status: "error",
          statusMessage: `Project ${update.projectId}: centralUcSubmitted (${update.centralUcSubmitted}) exceeds remaining central UC (${toNumber(remainingCentral)})`,
          data: {
            projectId: update.projectId,
            centralUcSubmitted: update.centralUcSubmitted,
            remainingCentralUc: toNumber(remainingCentral),
          },
        });
      }

      if (gt(update.stateUcSubmitted, remainingState)) {
        return res.status(400).json({
          status: "error",
          statusMessage: `Project ${update.projectId}: stateUcSubmitted (${update.stateUcSubmitted}) exceeds remaining state UC (${toNumber(remainingState)})`,
          data: {
            projectId: update.projectId,
            stateUcSubmitted: update.stateUcSubmitted,
            remainingStateUc: toNumber(remainingState),
          },
        });
      }
    }

    transaction = await db.sequelize.transaction();
    const results = [];

    for (const update of aggregatedByProjectId.values()) {
      const financial = await db.projectFinancialDetails.findOne({
        where: { projectId: update.projectId },
        order: [["createdAt", "ASC"]],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!financial) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          statusMessage: `projectFinancialDetails not found for projectId ${update.projectId}`,
        });
      }

      const certificate = await db.msdpUcCertificate.findOne({
        where: {
          project_id: update.projectId,
          is_deleted: 0,
        },
        order: [["id", "ASC"]],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (!certificate) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          statusMessage: `msdp_uc_certificate not found for project_id ${update.projectId}`,
        });
      }

      const nextCentralFin = toNumber(add(financial.totalCentralUcReceived, update.centralUcSubmitted));
      const nextStateFin = toNumber(add(financial.totalStateUcReceived, update.stateUcSubmitted));
      const nextCentralCert = toNumber(add(certificate.total_uc_received, update.centralUcSubmitted));
      const nextStateCert = toNumber(add(certificate.total_uc_received_state, update.stateUcSubmitted));

      await financial.update(
        {
          totalCentralUcReceived: nextCentralFin,
          totalStateUcReceived: nextStateFin,
        },
        { transaction }
      );

      await certificate.update(
        {
          total_uc_received: nextCentralCert,
          total_uc_received_state: nextStateCert,
        },
        { transaction }
      );

      results.push({
        projectId: update.projectId,
        centralUcSubmitted: update.centralUcSubmitted,
        stateUcSubmitted: update.stateUcSubmitted,
        financialDetails: {
          Id: financial.Id,
          totalCentralUcReceived: nextCentralFin,
          totalStateUcReceived: nextStateFin,
        },
        msdpUcCertificate: {
          id: certificate.id,
          total_uc_received: nextCentralCert,
          total_uc_received_state: nextStateCert,
        },
      });
    }

    await transaction.commit();
    transaction = null;

    const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
    await Promise.all(resolvedIds.map((id) => invalidateProjectCaches(id)));

    return res.status(200).json({
      status: "success",
      data: results,
    });
  } catch (error) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch (_) {
        /* already rolled back / finished */
      }
    }
    console.error("Internal API /projects/updateUc Error:", error.message);
    return res.status(500).json({
      status: "error",
      statusMessage: "Internal server error during UC update",
    });
  }
});

/**
 * Bulk-updates a boolean flag on projects.
 * Body: [{ projectId, [flagField] }, ...]
 * projectId may be projects.Id or projects.projectUniqueId.
 * Unmatched projectIds are skipped; returns success with updatedCount 0 if none resolve.
 */
const bulkUpdateProjectBooleanFlag = async (
  req,
  res,
  { flagField, routePath, errorLabel }
) => {
  try {
    const items = Array.isArray(req.body) ? req.body : null;
    if (!items || items.length === 0) {
      return res.status(400).json({
        status: "error",
        statusMessage: `Body must be a non-empty array of { projectId, ${flagField} } items`,
      });
    }

    const normalized = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i] || {};
      const projectId =
        item.projectId != null ? String(item.projectId).trim() : "";
      const flagValue = item[flagField];

      if (!projectId) {
        return res.status(400).json({
          status: "error",
          statusMessage: `Item at index ${i}: projectId is required`,
        });
      }
      if (typeof flagValue !== "boolean") {
        return res.status(400).json({
          status: "error",
          statusMessage: `Item at index ${i}: ${flagField} must be a boolean`,
        });
      }

      normalized.push({ projectId, flagValue });
    }

    const inputIds = [...new Set(normalized.map((n) => n.projectId))];
    const projects = await db.projects.findAll({
      where: {
        [db.Sequelize.Op.or]: [
          { Id: inputIds },
          { projectUniqueId: inputIds },
        ],
      },
      attributes: ["Id", "projectUniqueId"],
    });

    const idByInput = new Map();
    for (const project of projects) {
      idByInput.set(project.Id, project.Id);
      if (project.projectUniqueId) {
        idByInput.set(project.projectUniqueId, project.Id);
      }
    }

    // Last write would clobber Id vs projectUniqueId aliases in one payload
    // (SPARSH sends both; uniqueId often has no bill row so it was false).
    // OR is correct: a project is active if any alias says active.
    // Unmatched projectIds are skipped.
    const statusByProjectId = new Map();
    for (const item of normalized) {
      const resolvedId = idByInput.get(item.projectId);
      if (!resolvedId) continue;
      statusByProjectId.set(
        resolvedId,
        Boolean(statusByProjectId.get(resolvedId)) || Boolean(item.flagValue)
      );
    }

    const resolvedEntries = [...statusByProjectId.entries()];
    if (resolvedEntries.length === 0) {
      return res.status(200).json({
        status: "success",
        data: {
          updatedCount: 0,
          projects: [],
        },
      });
    }

    const caseFragments = [];
    const replacements = {};
    const resolvedIds = [];

    resolvedEntries.forEach(([projectId, flagValue], index) => {
      const idKey = `id${index}`;
      const flagKey = `flag${index}`;
      caseFragments.push(`WHEN :${idKey} THEN :${flagKey}`);
      replacements[idKey] = projectId;
      replacements[flagKey] = flagValue;
      resolvedIds.push(projectId);
    });

    replacements.ids = resolvedIds;

    const [, meta] = await db.sequelize.query(
      `
      UPDATE "projects"
      SET
        "${flagField}" = CASE "Id"
          ${caseFragments.join("\n          ")}
        END,
        "updatedAt" = NOW()
      WHERE "Id" IN (:ids)
      `,
      { replacements }
    );

    const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
    await invalidateProjectCaches(resolvedIds);

    return res.status(200).json({
      status: "success",
      data: {
        updatedCount: meta?.rowCount ?? resolvedIds.length,
        projects: resolvedEntries.map(([projectId, flagValue]) => ({
          projectId,
          [flagField]: flagValue,
        })),
      },
    });
  } catch (error) {
    console.error(`Internal API ${routePath} Error:`, error.message);
    return res.status(500).json({
      status: "error",
      statusMessage: `Internal server error during ${errorLabel}`,
    });
  }
};

// Route: PUT /api/internal/projects/updateActiveUcStatus
// Body: [{ projectId, hasActivePostSnaUc }, ...]
router.put("/projects/updateActiveUcStatus", verifyServiceKey, (req, res) =>
  bulkUpdateProjectBooleanFlag(req, res, {
    flagField: "hasActivePostSnaUc",
    routePath: "/projects/updateActiveUcStatus",
    errorLabel: "active UC status update",
  })
);

// Route: PUT /api/internal/projects/updateActiveUcReconciliationStatus
// Body: [{ projectId, hasActiveUcReconciliation }, ...]
router.put(
  "/projects/updateActiveUcReconciliationStatus",
  verifyServiceKey,
  (req, res) =>
    bulkUpdateProjectBooleanFlag(req, res, {
      flagField: "hasActiveUcReconciliation",
      routePath: "/projects/updateActiveUcReconciliationStatus",
      errorLabel: "active UC reconciliation status update",
    })
);

// Route: PUT /api/internal/projects/updateActiveTenderReconciliationStatus
// Body: [{ projectId, hasActiveTenderReconciliation }, ...]
router.put(
  "/projects/updateActiveTenderReconciliationStatus",
  verifyServiceKey,
  (req, res) =>
    bulkUpdateProjectBooleanFlag(req, res, {
      flagField: "hasActiveTenderReconciliation",
      routePath: "/projects/updateActiveTenderReconciliationStatus",
      errorLabel: "active tender reconciliation status update",
    })
);

// Route: PUT /api/internal/projects/updateActiveQprDropStatus
// Body: [{ projectId, hasActiveQprDrops }, ...]
router.put(
  "/projects/updateActiveQprDropStatus",
  verifyServiceKey,
  (req, res) =>
    bulkUpdateProjectBooleanFlag(req, res, {
      flagField: "hasActiveQprDrops",
      routePath: "/projects/updateActiveQprDropStatus",
      errorLabel: "active QPR drop status update",
    })
);

// Route: PUT /api/internal/projects/updateActiveSparshBillStatus
// Body: [{ projectId, hasActiveSparshBills }, ...]
router.put(
  "/projects/updateActiveSparshBillStatus",
  verifyServiceKey,
  (req, res) =>
    bulkUpdateProjectBooleanFlag(req, res, {
      flagField: "hasActiveSparshBills",
      routePath: "/projects/updateActiveSparshBillStatus",
      errorLabel: "active SPARSH bill status update",
    })
);

// Route: GET /api/internal/projects/all-financials
// Fetches all projects with their financial and sharing ratio details.
// Optional ?stateId= filters to one state; omitted returns every state
// (used by FMS's Ministry-wide UC report, which also needs district/sector/
// approval-year names for display, hence the extra includes below).
router.get("/projects/all-financials", verifyServiceKey, async (req, res) => {
  try {
    const { stateId } = req.query;
    const projects = await db.projects.findAll({
      attributes: ["Id", "projectUniqueId", "projectName", "stateId", "sharingRatioId", "legacyId"],
      ...(stateId ? { where: { stateId } } : {}),
      include: [
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
          attributes: ["totalProjectCost", "centralSupport", "stateSupport", "totalCentralUcReceived", "totalStateUcReceived", "total_billed_amount", "total_billed_amount_rupees"],
        },
        {
          model: db.sharingRatios,
          as: "sharingRatio",
          attributes: ["central_share", "state_share"],
        },
        {
          model: db.districts,
          as: "district",
          attributes: ["Id", "name"],
          include: [{ model: db.states, as: "state", attributes: ["Id", "name"] }],
        },
        {
          model: db.sectors,
          as: "sector",
          attributes: ["Id", "name"],
          required: false,
        },
        {
          model: db.financialYears,
          as: "approvalFinancialYear",
          attributes: ["Id", "value"],
          required: false,
        },
      ]
    });

    const projectsJson = projects.map((p) => p.get({ plain: true }));

    // Same fix as /projects/batch: overwrite financialDetails.totalCentralUcReceived /
    // totalStateUcReceived with the combined cert+bills+PFMS/SPARSH evidence, since
    // FMS reads those nested fields directly and would otherwise see the raw,
    // cert-only cached value.
    const projectService = require("../services/projectService");
    const ucShareByProjectId = await projectService.getUcShareSummariesByProjectId(
      projectsJson.map((p) => p.Id)
    );
    for (const project of projectsJson) {
      const summary = ucShareByProjectId.get(project.Id);
      if (summary && project.financialDetails) {
        project.financialDetails.totalCentralUcReceived = summary.totalUtilizedAgainstCenter;
        project.financialDetails.totalStateUcReceived = summary.totalUtilizedAgainstState;
      }
    }

    return res.status(200).json({
      status: "success",
      data: projectsJson,
    });
  } catch (error) {
    console.error("Internal API /projects/all-financials Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during fetching all projects financials",
    });
  }
});

// Route: GET /api/internal/projects/:projectId
// Legacy singular endpoint for FMS backwards compatibility
router.get("/projects/:projectId", verifyServiceKey, async (req, res) => {
  try {
    const { projectId } = req.params;

    const project = await db.projects.findOne({
      where: { Id: projectId },
      include: [
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
        },
        {
          model: db.sharingRatios,
          as: "sharingRatio",
        },
        {
          model: db.districts,
          as: "district",
          attributes: ["Id", "name", "districtCode", "stateId"],
        },
      ],
    });

    if (!project) {
      return res.status(404).json({
        status: "error",
        message: "Project not found",
      });
    }

    const projectJson = project.get({ plain: true });

    // Same fix as /projects/batch and /projects/all-financials — overwrite the
    // nested financialDetails UC fields with the combined cert+bills+PFMS/SPARSH
    // evidence so FMS's readFinancialsInLakhs doesn't see the raw, cert-only value.
    const projectService = require("../services/projectService");
    const ucShareByProjectId = await projectService.getUcShareSummariesByProjectId([projectJson.Id]);
    const summary = ucShareByProjectId.get(projectJson.Id);
    if (summary && projectJson.financialDetails) {
      projectJson.financialDetails.totalCentralUcReceived = summary.totalUtilizedAgainstCenter;
      projectJson.financialDetails.totalStateUcReceived = summary.totalUtilizedAgainstState;
    }

    return res.status(200).json({
      status: "success",
      data: projectJson,
    });
  } catch (error) {
    console.error("Internal API singular project fetch error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
});

// Route: POST /api/internal/projects/:projectId/uc-update
// Called by FMS on UC reconciliation submit to overwrite UC amounts (₹ Lakhs) on
// projectFinancialDetails and the first active msdp_uc_certificate row.
router.post("/projects/:projectId/uc-update", authMiddleware, getGenericFileUpload(), async (req, res) => {
  const transaction = await db.sequelize.transaction();
  try {
    const { projectId } = req.params;
    const {
      centralUcAmount = 0,
      stateUcAmount = 0,
      reconciliationId,
      projectUniqueId: bodyProjectUniqueId,
      remarks,
    } = req.body || {};
    const updatedBy = req.user.userId;
    const ucDocument = req.file?.path || req.body?.ucDocument;

    const centralAdd = D(centralUcAmount);
    const stateAdd = D(stateUcAmount);

    if (remarks != null && typeof remarks !== "string") {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: "remarks must be a string",
      });
    }

    if (typeof remarks === "string" && remarks.length > 500) {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: "remarks must not exceed 500 characters",
      });
    }

    if (typeof ucDocument !== "string" || !ucDocument.trim()) {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: "ucDocument is required and must be a document URL or path",
      });
    }

    if (!gt(centralAdd, 0) && !gt(stateAdd, 0)) {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: "At least one UC amount must be greater than 0",
      });
    }

    const project = await db.projects.findOne({
      where: {
        [db.Sequelize.Op.or]: [{ Id: projectId }, { projectUniqueId: projectId }],
      },
      include: [
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
        },
      ],
      transaction,
    });

    if (!project) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: "Project not found",
      });
    }

    if (!project.financialDetails) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: "Project financial details not found",
      });
    }

    // Lock financial details first, matching /projects/updateUc lock order.
    // This serializes concurrent UC writes before old values are captured.
    const fin = await db.projectFinancialDetails.findOne({
      where: { projectId: project.Id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!fin) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: "Project financial details not found",
      });
    }

    const certificate = await db.msdpUcCertificate.findOne({
      where: {
        project_id: project.Id,
        is_deleted: 0,
      },
      order: [["id", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!certificate) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: `msdp_uc_certificate not found for project_id ${project.Id}`,
      });
    }

    // Previous central UC in Lakhs = totalCentralUcReceived (kept in sync with
    // msdp_uc_certificate) plus approved SPARSH bills in
    // pmjvkfms."fmsSparshBill". pmjvk_bills is not added here — those
    // rows now live in fmsSparshBill / pfmsData.
    const baseUcLakhs = D(fin.totalCentralUcReceived);

    const sparshRes = await db.sequelize.query(
      // fmsSparshBill.projectId stores projectUniqueId, not the internal Id.
      `SELECT COALESCE(SUM(CAST(pf."centerShareBill" AS NUMERIC)), 0) AS sum
       FROM pmjvkfms."fmsSparshBill" pf
       WHERE pf."projectId" = :projectUniqueId AND pf.status = 3`,
      {
        replacements: { projectUniqueId: project.projectUniqueId },
        type: db.sequelize.QueryTypes.SELECT,
        transaction,
      }
    );
    const sparshLakhs = rupeesToLakhs(sparshRes[0]?.sum);

    const previousCentralUc = add(baseUcLakhs, sparshLakhs);
    const previousStateUc = D(fin.totalStateUcReceived);
    const centralSupport = D(fin.centralSupport);
    const stateSupport = D(fin.stateSupport);
    const newCentralUc = centralAdd; // Direct overwrite
    const newStateUc = gt(stateAdd, 0) ? stateAdd : previousStateUc;

    if (gt(centralSupport, 0) && gt(newCentralUc, centralSupport)) {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: `Central UC cannot exceed central support (${toNumber(centralSupport)} Lakhs)`,
      });
    }

    if (gt(stateSupport, 0) && gt(newStateUc, stateSupport)) {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: `State UC cannot exceed state support (${toNumber(stateSupport)} Lakhs)`,
      });
    }

    await db.projectUcReconciliationHistory.create(
      {
        project_id: project.Id,
        project_unique_id: project.projectUniqueId || bodyProjectUniqueId || null,
        certificate_id: certificate.id,
        reconciliation_id:
          reconciliationId == null ? null : String(reconciliationId),
        previous_central_uc: toNumber(previousCentralUc),
        new_central_uc: toNumber(newCentralUc),
        previous_state_uc: toNumber(previousStateUc),
        new_state_uc: toNumber(newStateUc),
        remarks: typeof remarks === "string" ? remarks.trim() || null : null,
        uc_document:
          typeof ucDocument === "string" ? ucDocument.trim() || null : null,
        updated_by: updatedBy == null ? null : String(updatedBy),
        created_at: new Date(),
      },
      { transaction }
    );

    await fin.update(
      {
        totalCentralUcReceived: toNumber(newCentralUc),
        totalStateUcReceived: toNumber(newStateUc),
        updatedBy: updatedBy || null,
      },
      { transaction }
    );

    const certificateUpdate = {
      total_uc_received: toNumber(newCentralUc),
      total_uc_received_state: toNumber(newStateUc),
      updated_by: updatedBy || null,
    };
    if (remarks !== undefined) {
      certificateUpdate.remark = remarks == null ? null : remarks.trim() || null;
    }
    if (ucDocument !== undefined) {
      certificateUpdate.uc_document =
        ucDocument == null ? null : ucDocument.trim() || null;
    }

    await certificate.update(certificateUpdate, { transaction });

    await transaction.commit();
    const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
    await invalidateProjectCaches(project.Id);

    return res.status(200).json({
      status: "success",
      data: {
        projectId: project.Id,
        projectUniqueId: project.projectUniqueId || bodyProjectUniqueId || null,
        reconciliationId: reconciliationId || null,
        previousCentralUc: toNumber(previousCentralUc),
        newCentralUc: toNumber(newCentralUc),
        previousStateUc: toNumber(previousStateUc),
        newStateUc: toNumber(newStateUc),
        updatedUcAmount: toNumber(centralAdd),
        msdpUcCertificate: {
          id: certificate.id,
          total_uc_received: toNumber(newCentralUc),
          total_uc_received_state: toNumber(newStateUc),
          updated_by: updatedBy || null,
        },
      },
    });
  } catch (error) {
    await transaction.rollback();
    console.error("Internal API /projects/:projectId/uc-update Error:", error.message);
    return res.status(500).json({
      status: "error",
      statusMessage: "Internal server error during UC reconciliation update",
    });
  }
});

// Legacy route retained unchanged for existing callers.
router.patch("/projects/:projectId/uc-reconciliation", verifyServiceKey, async (req, res) => {
  const transaction = await db.sequelize.transaction();
  try {
    const { projectId } = req.params;
    const {
      centralUcAmount = 0,
      stateUcAmount = 0,
      reconciliationId,
      updatedBy,
      projectUniqueId: bodyProjectUniqueId,
    } = req.body || {};

    const centralAdd = D(centralUcAmount);
    const stateAdd = D(stateUcAmount);

    if (!gt(centralAdd, 0) && !gt(stateAdd, 0)) {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: "At least one UC amount must be greater than 0",
      });
    }

    const project = await db.projects.findOne({
      where: {
        [db.Sequelize.Op.or]: [{ Id: projectId }, { projectUniqueId: projectId }],
      },
      include: [
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
        },
      ],
      transaction,
    });

    if (!project) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: "Project not found",
      });
    }

    const fin = project.financialDetails;
    if (!fin) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: "Project financial details not found",
      });
    }

    // Previous central UC in Lakhs = totalCentralUcReceived (kept in sync with
    // msdp_uc_certificate) plus approved SPARSH bills in
    // pmjvkfms."fmsSparshBill". pmjvk_bills is not added here — those
    // rows now live in fmsSparshBill / pfmsData.
    const baseUcLakhs = D(fin.totalCentralUcReceived);

    const sparshRes = await db.sequelize.query(
      // fmsSparshBill.projectId stores projectUniqueId, not the internal Id.
      `SELECT COALESCE(SUM(CAST(pf."centerShareBill" AS NUMERIC)), 0) AS sum
       FROM pmjvkfms."fmsSparshBill" pf
       WHERE pf."projectId" = :projectUniqueId AND pf.status = 3`,
      {
        replacements: { projectUniqueId: project.projectUniqueId },
        type: db.sequelize.QueryTypes.SELECT,
        transaction,
      }
    );
    const sparshLakhs = rupeesToLakhs(sparshRes[0]?.sum);

    const previousCentralUc = add(baseUcLakhs, sparshLakhs);
    const previousStateUc = D(fin.totalStateUcReceived);
    const centralSupport = D(fin.centralSupport);
    const stateSupport = D(fin.stateSupport);
    const newCentralUc = centralAdd; // Direct overwrite
    const newStateUc = gt(stateAdd, 0) ? stateAdd : previousStateUc;

    if (gt(centralSupport, 0) && gt(newCentralUc, centralSupport)) {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: `Central UC cannot exceed central support (${toNumber(centralSupport)} Lakhs)`,
      });
    }

    if (gt(stateSupport, 0) && gt(newStateUc, stateSupport)) {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: `State UC cannot exceed state support (${toNumber(stateSupport)} Lakhs)`,
      });
    }

    const certificate = await db.msdpUcCertificate.findOne({
      where: {
        project_id: project.Id,
        is_deleted: 0,
      },
      order: [["id", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!certificate) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: `msdp_uc_certificate not found for project_id ${project.Id}`,
      });
    }

    await fin.update(
      {
        totalCentralUcReceived: toNumber(newCentralUc),
        totalStateUcReceived: toNumber(newStateUc),
        updatedBy: updatedBy || null,
      },
      { transaction }
    );

    await certificate.update(
      {
        total_uc_received: toNumber(newCentralUc),
        total_uc_received_state: toNumber(newStateUc),
        updated_by: updatedBy || null,
      },
      { transaction }
    );

    await transaction.commit();

    const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
    await invalidateProjectCaches(project.Id);

    return res.status(200).json({
      status: "success",
      data: {
        projectId: project.Id,
        projectUniqueId: project.projectUniqueId || bodyProjectUniqueId || null,
        reconciliationId: reconciliationId || null,
        previousCentralUc: toNumber(previousCentralUc),
        newCentralUc: toNumber(newCentralUc),
        previousStateUc: toNumber(previousStateUc),
        newStateUc: toNumber(newStateUc),
        updatedUcAmount: toNumber(centralAdd),
        msdpUcCertificate: {
          id: certificate.id,
          total_uc_received: toNumber(newCentralUc),
          total_uc_received_state: toNumber(newStateUc),
          updated_by: updatedBy || null,
        },
      },
    });
  } catch (error) {
    await transaction.rollback();
    console.error("Internal API /projects/:projectId/uc-reconciliation Error:", error.message);
    return res.status(500).json({
      status: "error",
      statusMessage: "Internal server error during UC reconciliation update",
    });
  }
});

// Route: PATCH /api/internal/projects/:projectId/tender-reconciliation
// Updates project financial share/cost fields after tender reconciliation
router.patch("/projects/:projectId/tender-reconciliation", verifyServiceKey, async (req, res) => {
  const transaction = await db.sequelize.transaction();
  try {
    const { projectId } = req.params;
    const {
      centralShare,
      stateShare,
      topupShare,
      projectCost,
      updatedBy,
    } = req.body || {};

    const financialDetails = await db.projectFinancialDetails.findOne({
      where: { projectId },
      transaction,
    });

    if (!financialDetails) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: "Project financial details not found",
      });
    }

    await financialDetails.update(
      {
        centralSupport: centralShare,
        stateSupport: stateShare,
        topupShare,
        totalProjectCost: projectCost,
        updatedBy: updatedBy || null,
      },
      { transaction }
    );

    const project = await db.projects.findByPk(projectId, {
      attributes: ["Id", "nUnits"],
      transaction,
    });

    const nUnits = D(project?.nUnits);
    const droppedUnitsSum = await db.projectUnitDetails.sum("droppedUnit", {
      where: {
        projectId,
        [db.Sequelize.Op.or]: [{ isDeleted: 0 }, { isDeleted: null }],
      },
      transaction,
    });
    const droppedUnits = D(droppedUnitsSum);
    const effectiveUnits = sub(nUnits, droppedUnits);

    let unitsUpdated = 0;
    if (gt(effectiveUnits, 0)) {
      const divisor = effectiveUnits;
      const toPerUnit = (value) => {
        if (value == null || value === "") return null;
        try {
          const parsed = new Decimal(value);
          if (!parsed.isFinite()) return null;
          return toNumber(div(parsed, divisor));
        } catch {
          return null;
        }
      };

      [unitsUpdated] = await db.projectUnitDetails.update(
        {
          centralShare: toPerUnit(centralShare),
          stateShare: toPerUnit(stateShare),
          topupShare: toPerUnit(topupShare),
          unitCost: toPerUnit(projectCost),
          updatedBy: updatedBy || null,
        },
        {
          where: { projectId },
          transaction,
        }
      );
    }

    await transaction.commit();

    const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
    await invalidateProjectCaches(projectId);

    return res.status(200).json({
      status: "success",
      data: {
        projectId,
        centralSupport: financialDetails.centralSupport,
        stateSupport: financialDetails.stateSupport,
        topupShare: financialDetails.topupShare,
        totalProjectCost: financialDetails.totalProjectCost,
        updatedBy: financialDetails.updatedBy,
        unitsUpdated,
        nUnits: toNumber(nUnits),
        droppedUnits: toNumber(droppedUnits),
        effectiveUnits: toNumber(effectiveUnits),
      },
    });
  } catch (error) {
    await transaction.rollback();
    console.error(
      "Internal API /projects/:projectId/tender-reconciliation Error:",
      error.message
    );
    return res.status(500).json({
      status: "error",
      statusMessage: "Internal server error during tender reconciliation update",
    });
  }
});

// Route: PATCH /api/internal/projects/:projectId/billed-amount
// Called by FMS when a SPARSH bill is approved by the ministry.
// billedAmountRupees / unholdAmountRupees are the shareable remainder (central
// + state), not the gross bill. A bill that is entirely top-up sends 0 for
// both and a positive topupShareRupees. topupShareRupees is added, in rupees,
// onto projectFinancialDetails.topupBill only — it is not folded into
// topupShare, totalProjectCost, total_billed_amount, the share-bill columns,
// or the held amounts.
router.patch("/projects/:projectId/billed-amount", verifyServiceKey, async (req, res) => {
  const transaction = await db.sequelize.transaction();
  try {
    const { projectId } = req.params;
    const {
      billedAmountRupees = 0,
      // Optional: the central/state split of billedAmountRupees (should sum
      // to it exactly). Tracked separately in central_share_bill/
      // state_share_bill so eligibility checks against centralSupport can
      // compare central-only figures instead of the combined gross total —
      // without this, a project's central headroom looked exhausted using
      // money that was actually the state's share.
      centralShareBilledRupees = 0,
      stateShareBilledRupees = 0,
      // Optional: when a bill's shareable remainder was being held pending
      // approval, PAO's final approval both adds it to billed AND releases
      // the hold — done atomically in this same transaction so the two never
      // drift out of sync. The amount is that remainder, not the gross bill.
      // A pure top-up close sends 0, which leaves the held columns unchanged.
      unholdAmountRupees = 0,
      // Optional: reverses a previous billed conversion — used when PAO
      // rejects a bill it had already approved (money was booked as billed
      // at that approval, so undoing it must subtract it back out).
      unbillAmountRupees = 0,
      // Optional: the central/state split of unbillAmountRupees to reverse
      // out of central_share_bill/state_share_bill symmetrically.
      centralShareUnbilledRupees = 0,
      stateShareUnbilledRupees = 0,
      // Optional: SPARSH top-up portion of this close, in rupees. Added to
      // topupBill as rupees, with no conversion, and nowhere else.
      topupShareRupees = 0,
      updatedBy,
    } = req.body || {};

    const amountRupees = D(billedAmountRupees);
    const centralShareAmountRupees = D(centralShareBilledRupees);
    const stateShareAmountRupees = D(stateShareBilledRupees);
    const releaseRupees = D(unholdAmountRupees);
    const reverseRupees = D(unbillAmountRupees);
    const centralShareReverseRupees = D(centralShareUnbilledRupees);
    const stateShareReverseRupees = D(stateShareUnbilledRupees);
    const topupRupees = D(topupShareRupees);

    if (!gt(amountRupees, 0) && !gt(reverseRupees, 0) && !gt(topupRupees, 0)) {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: "Either billedAmountRupees, unbillAmountRupees, or topupShareRupees must be greater than 0",
      });
    }

    const project = await db.projects.findOne({
      where: {
        [db.Sequelize.Op.or]: [{ Id: projectId }, { projectUniqueId: projectId }],
      },
      include: [
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
        },
      ],
      transaction,
    });

    if (!project) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: "Project not found",
      });
    }

    const fin = project.financialDetails;
    if (!fin) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: "Project financial details not found",
      });
    }

    // total_billed_amount holds plain rupees (same value as
    // total_billed_amount_rupees) — NOT lakhs like the rest of
    // financialDetails. This used to write a ÷100000 lakhs figure into
    // total_billed_amount here, which was wrong: it made every bill this
    // route processed store a value ~100,000x too small in that column,
    // while total_billed_amount_rupees stayed correct — the two columns
    // silently diverging on every write.
    const previousRupees = D(fin.total_billed_amount_rupees ?? fin.total_billed_amount);
    const newRupees = max(0, sub(add(previousRupees, amountRupees), reverseRupees));

    // central_share_bill/state_share_bill track the central/state split of
    // total_billed_amount — kept in sync the same way, so eligibility checks
    // against centralSupport (central-only) don't have to fall back to the
    // combined gross total, which double-counts the state's share against
    // the central ceiling.
    const previousCentralShareRupees = D(fin.central_share_bill);
    const newCentralShareRupees = max(0, sub(add(previousCentralShareRupees, centralShareAmountRupees), centralShareReverseRupees));
    const previousStateShareRupees = D(fin.state_share_bill);
    const newStateShareRupees = max(0, sub(add(previousStateShareRupees, stateShareAmountRupees), stateShareReverseRupees));

    const previousHeldRupees = D(fin.held_amount_rupees);
    const previousHeldLakhs = D(fin.held_amount);
    const releaseLakhs = rupeesToLakhs(releaseRupees);
    const newHeldRupees = gt(releaseRupees, 0) ? max(0, sub(previousHeldRupees, releaseRupees)) : previousHeldRupees;
    const newHeldLakhs = gt(releaseRupees, 0) ? max(0, sub(previousHeldLakhs, releaseLakhs)) : previousHeldLakhs;

    // The bill's central share moves from held_amount_central to
    // central_share_bill atomically with the gross release above — the
    // central portion being released is exactly centralShareAmountRupees
    // (the same central share simultaneously being added to
    // central_share_bill), not the gross unholdAmountRupees, or the state's
    // share would get double-released from the central-only hold total.
    const previousHeldCentralRupees = D(fin.held_amount_central_rupees);
    const previousHeldCentralLakhs = D(fin.held_amount_central);
    const releaseCentralLakhs = rupeesToLakhs(centralShareAmountRupees);
    const newHeldCentralRupees = gt(releaseRupees, 0) ? max(0, sub(previousHeldCentralRupees, centralShareAmountRupees)) : previousHeldCentralRupees;
    const newHeldCentralLakhs = gt(releaseRupees, 0) ? max(0, sub(previousHeldCentralLakhs, releaseCentralLakhs)) : previousHeldCentralLakhs;

    // topupBill is rupees, same as total_billed_amount and the share-bill
    // columns. FMS already sends rupees, so add that figure onto the existing
    // value. topupShare stays in lakhs and is not written here.
    const previousTopupBillRupees = D(fin.topupBill);
    const newTopupBillRupees = gt(topupRupees, 0)
      ? add(previousTopupBillRupees, topupRupees)
      : previousTopupBillRupees;

    await fin.update(
      {
        total_billed_amount_rupees: toNumber(newRupees),
        total_billed_amount: toNumber(newRupees),
        central_share_bill: toNumber(newCentralShareRupees),
        state_share_bill: toNumber(newStateShareRupees),
        held_amount_rupees: toNumber(newHeldRupees),
        held_amount: toNumber(newHeldLakhs),
        held_amount_central_rupees: toNumber(newHeldCentralRupees),
        held_amount_central: toNumber(newHeldCentralLakhs),
        ...(gt(topupRupees, 0) ? { topupBill: toNumber(newTopupBillRupees) } : {}),
        updatedBy: updatedBy || null,
      },
      { transaction }
    );

    await transaction.commit();

    const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
    await invalidateProjectCaches(project.Id);

    return res.status(200).json({
      status: "success",
      data: {
        projectId: project.Id,
        projectUniqueId: project.projectUniqueId || null,
        previousRupees: toNumber(previousRupees),
        newRupees: toNumber(newRupees),
        previousCentralShareRupees: toNumber(previousCentralShareRupees),
        newCentralShareRupees: toNumber(newCentralShareRupees),
        previousStateShareRupees: toNumber(previousStateShareRupees),
        newStateShareRupees: toNumber(newStateShareRupees),
        addedRupees: toNumber(amountRupees),
        reversedRupees: toNumber(reverseRupees),
        previousHeldRupees: toNumber(previousHeldRupees),
        newHeldRupees: toNumber(newHeldRupees),
        previousHeldLakhs: toNumber(previousHeldLakhs),
        newHeldLakhs: toNumber(newHeldLakhs),
        previousTopupBillRupees: toNumber(previousTopupBillRupees),
        newTopupBillRupees: toNumber(newTopupBillRupees),
        addedTopupShareRupees: toNumber(topupRupees),
      },
    });
  } catch (error) {
    await transaction.rollback();
    console.error("Internal API /projects/:projectId/billed-amount Error:", error.message);
    return res.status(500).json({
      status: "error",
      statusMessage: "Internal server error during billed amount update",
    });
  }
});

// Route: PATCH /api/internal/projects/:projectId/held-amount
// Called by FMS to reserve ("hold") a SPARSH bill's netAmount against a
// project when it's linked/allocated, and to release ("unhold") it if the
// bill is rejected at any stage. (PAO's final approval releases the hold via
// the billed-amount route above instead, atomically with the billed increment.)
router.patch("/projects/:projectId/held-amount", verifyServiceKey, async (req, res) => {
  const transaction = await db.sequelize.transaction();
  try {
    const { projectId } = req.params;
    const { action, amountRupees = 0, centralShareAmountRupees, updatedBy } = req.body || {};

    const amount = D(amountRupees);
    if (!gt(amount, 0)) {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: "amountRupees must be greater than 0",
      });
    }
    // centralShareAmountRupees is the central-only slice of amountRupees
    // (amountRupees itself is the bill's full gross central+state amount).
    // Optional so existing callers that never split it out (vouchers, which
    // have no central/state concept) keep working exactly as before — the
    // whole amount is then treated as central, same as pre-existing
    // behavior, so this change is a no-op for them.
    const centralAmount = centralShareAmountRupees != null ? D(centralShareAmountRupees) : amount;
    if (action !== "hold" && action !== "unhold") {
      await transaction.rollback();
      return res.status(400).json({
        status: "error",
        statusMessage: "action must be 'hold' or 'unhold'",
      });
    }

    const project = await db.projects.findOne({
      where: {
        [db.Sequelize.Op.or]: [{ Id: projectId }, { projectUniqueId: projectId }],
      },
      include: [
        {
          model: db.projectFinancialDetails,
          as: "financialDetails",
        },
      ],
      transaction,
    });

    if (!project) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: "Project not found",
      });
    }

    const fin = project.financialDetails;
    if (!fin) {
      await transaction.rollback();
      return res.status(404).json({
        status: "error",
        statusMessage: "Project financial details not found",
      });
    }

    const previousRupees = D(fin.held_amount_rupees);
    const previousLakhs = D(fin.held_amount);
    const deltaLakhs = rupeesToLakhs(amount);

    const newRupees = action === "hold"
      ? add(previousRupees, amount)
      : max(0, sub(previousRupees, amount));
    const newLakhs = action === "hold"
      ? add(previousLakhs, deltaLakhs)
      : max(0, sub(previousLakhs, deltaLakhs));

    const previousCentralRupees = D(fin.held_amount_central_rupees);
    const previousCentralLakhs = D(fin.held_amount_central);
    const deltaCentralLakhs = rupeesToLakhs(centralAmount);

    const newCentralRupees = action === "hold"
      ? add(previousCentralRupees, centralAmount)
      : max(0, sub(previousCentralRupees, centralAmount));
    const newCentralLakhs = action === "hold"
      ? add(previousCentralLakhs, deltaCentralLakhs)
      : max(0, sub(previousCentralLakhs, deltaCentralLakhs));

    await fin.update(
      {
        held_amount_rupees: toNumber(newRupees),
        held_amount: toNumber(newLakhs),
        held_amount_central_rupees: toNumber(newCentralRupees),
        held_amount_central: toNumber(newCentralLakhs),
        updatedBy: updatedBy || null,
      },
      { transaction }
    );

    await transaction.commit();

    const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
    await invalidateProjectCaches(project.Id);

    return res.status(200).json({
      status: "success",
      data: {
        projectId: project.Id,
        projectUniqueId: project.projectUniqueId || null,
        action,
        previousRupees: toNumber(previousRupees),
        newRupees: toNumber(newRupees),
        previousLakhs: toNumber(previousLakhs),
        newLakhs: toNumber(newLakhs),
        previousCentralRupees: toNumber(previousCentralRupees),
        newCentralRupees: toNumber(newCentralRupees),
        previousCentralLakhs: toNumber(previousCentralLakhs),
        newCentralLakhs: toNumber(newCentralLakhs),
      },
    });
  } catch (error) {
    await transaction.rollback();
    console.error("Internal API /projects/:projectId/held-amount Error:", error.message);
    return res.status(500).json({
      status: "error",
      statusMessage: "Internal server error during held amount update",
    });
  }
});

// Route: GET /api/internal/projects/:projectId/milestones/:milestoneId

// Validates and returns the milestone for a project
router.get("/projects/:projectId/milestones/:milestoneId", verifyServiceKey, async (req, res) => {
  try {
    const { projectId, milestoneId } = req.params;

    const milestone = await db.projectMilestones.findOne({
      where: {
        Id: milestoneId,
        projectId: projectId,
      },
    });

    if (!milestone) {
      return res.status(404).json({
        status: "error",
        message: "Milestone not found for this project",
      });
    }

    return res.status(200).json({
      status: "success",
      data: milestone,
    });
  } catch (error) {
    console.error("Internal API milestone fetch error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error",
    });
  }
});

// Route: POST /api/internal/users/batch
// Fetches batch of user stubs (including encrypted name/phoneNumber fields)
router.post("/users/batch", verifyServiceKey, async (req, res) => {
  try {
    const { userIds } = req.body;
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(200).json({ status: "success", data: [] });
    }

    const usersList = await db.users.findAll({
      where: { Id: userIds },
      attributes: ["Id", "name", "phoneNumber", "roleId", "stateId", "districtId", "cgoId"],
      include: [
        { model: db.roles, as: "role", attributes: ["Id", "name", "label"] },
        { model: db.states, as: "state", attributes: ["Id", "name"] },
        { model: db.districts, as: "district", attributes: ["Id", "name"] }
      ]
    });

    return res.status(200).json({
      status: "success",
      data: usersList,
    });
  } catch (error) {
    console.error("Internal API /users/batch Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during batch users fetch",
    });
  }
});

// Route: POST /api/internal/contractors/batch
// Fetches batch of contractors
router.post("/contractors/batch", verifyServiceKey, async (req, res) => {
  try {
    const { contractorIds } = req.body;
    if (!Array.isArray(contractorIds) || contractorIds.length === 0) {
      return res.status(200).json({ status: "success", data: [] });
    }

    const contractorsList = await db.contractors.findAll({
      where: { Id: contractorIds },
    });

    return res.status(200).json({
      status: "success",
      data: contractorsList,
    });
  } catch (error) {
    console.error("Internal API /contractors/batch Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during batch contractors fetch",
    });
  }
});

// Route: POST /api/internal/permissions/check
// Remote authorization service call
router.post("/permissions/check", verifyServiceKey, async (req, res) => {
  try {
    const { userId, moduleSlug, permissionSlug } = req.body;
    if (!userId || !moduleSlug) {
      return res.status(400).json({ status: "error", message: "userId and moduleSlug are required" });
    }

    const user = await db.users.findByPk(userId);
    if (!user || !user.roleId) {
      return res.status(200).json({ status: "success", hasAccess: false, message: "User or role not found" });
    }

    const module = await db.appModules.findOne({ where: { slug: moduleSlug, isActive: true } });
    if (!module) {
      return res.status(200).json({ status: "success", hasAccess: false, message: "Module not found or inactive" });
    }

    const whereClause = { roleId: user.roleId, moduleId: module.Id };

    if (permissionSlug) {
      const permission = await db.appPermissions.findOne({ where: { slug: permissionSlug, moduleId: module.Id, isActive: true } });
      if (!permission) {
        return res.status(200).json({ status: "success", hasAccess: false, message: "Permission not found" });
      }
      whereClause.permissionId = permission.Id;
    } else {
      whereClause.permissionId = null;
    }

    const rolePermission = await db.rolePermissions.findOne({ where: whereClause });
    return res.status(200).json({
      status: "success",
      hasAccess: !!rolePermission
    });
  } catch (error) {
    console.error("Internal API /permissions/check Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during permission verification",
    });
  }
});

// Route: POST /api/internal/permissions/check-any
// Remote verification for any permission pairs
router.post("/permissions/check-any", verifyServiceKey, async (req, res) => {
  try {
    const { userId, pairs } = req.body;
    if (!userId || !Array.isArray(pairs) || pairs.length === 0) {
      return res.status(400).json({ status: "error", message: "userId and non-empty pairs array are required" });
    }

    const user = await db.users.findByPk(userId);
    if (!user || !user.roleId) {
      return res.status(200).json({ status: "success", hasAccess: false });
    }

    const roleId = user.roleId;

    for (const [moduleSlug, permissionSlug] of pairs) {
      const module = await db.appModules.findOne({ where: { slug: moduleSlug, isActive: true } });
      if (!module) continue;
      const permission = await db.appPermissions.findOne({ where: { slug: permissionSlug, moduleId: module.Id, isActive: true } });
      if (!permission) continue;
      const rolePermission = await db.rolePermissions.findOne({ where: { roleId, moduleId: module.Id, permissionId: permission.Id } });
      if (rolePermission) {
        return res.status(200).json({ status: "success", hasAccess: true });
      }
    }

    return res.status(200).json({
      status: "success",
      hasAccess: false
    });
  } catch (error) {
    console.error("Internal API /permissions/check-any Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during batch permissions check",
    });
  }
});

// Route: POST /api/internal/users/by-roles
// Fetches user IDs matching the specified role labels
router.post("/users/by-roles", verifyServiceKey, async (req, res) => {
  try {
    const { roleLabels } = req.body;
    if (!Array.isArray(roleLabels) || roleLabels.length === 0) {
      return res.status(200).json({ status: "success", data: [] });
    }

    const users = await db.users.findAll({
      include: [
        {
          model: db.roles,
          as: "role",
          where: {
            label: {
              [db.Sequelize.Op.in]: roleLabels,
            },
          },
          required: true,
        },
      ],
      attributes: ["Id"],
    });

    return res.status(200).json({
      status: "success",
      data: users,
    });
  } catch (error) {
    console.error("Internal API /users/by-roles Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during users by roles fetch",
    });
  }
});

// Route: GET /api/internal/states
// Fetches all states
router.get("/states", verifyServiceKey, async (req, res) => {
  try {
    const states = await db.states.findAll({ attributes: ["Id", "name", "shortName", "stateCode", "pmjvkSlsCode", "pmjvkBankName", "pmjvkBankAccount", "pmjvkIfscCode", "pmjvkSparshSharingRatio"] });
    return res.status(200).json({ status: "success", data: states });
  } catch (error) {
    console.error("Internal API /states Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during states fetch",
    });
  }
});

// Route: GET /api/internal/states/majority-sharing-ratio
// A project's sharing ratio is picked per-project from a per-state catalog of
// valid ratios (e.g. Sikkim has 90:10, 100:0, 80:20, 85:15 all valid) — there's
// no single "the state's ratio". Used by FMS to show a best-guess sharing
// ratio for SPARSH bills that aren't linked to a project yet: the ratio most
// commonly used among that state's already-mapped projects.
router.get("/states/majority-sharing-ratio", verifyServiceKey, async (req, res) => {
  try {
    // Sequelize's query builder has no clean way to express "top 1 row per
    // group" (that needs a window function), so fetch per-(state, ratio)
    // counts via the ORM's group/aggregate support, then pick the max per
    // state in application code instead of dropping to raw SQL.
    const counts = await db.projects.findAll({
      where: {
        stateId: { [db.Sequelize.Op.ne]: null },
        sharingRatioId: { [db.Sequelize.Op.ne]: null },
      },
      attributes: [
        "stateId",
        [db.sequelize.col("sharingRatio.central_share"), "central_share"],
        [db.sequelize.col("sharingRatio.state_share"), "state_share"],
        [db.sequelize.fn("COUNT", db.sequelize.col("projects.Id")), "cnt"],
      ],
      include: [
        {
          model: db.sharingRatios,
          as: "sharingRatio",
          attributes: [],
          required: true,
        },
      ],
      group: ["projects.stateId", "sharingRatio.central_share", "sharingRatio.state_share"],
      raw: true,
    });

    const majorityByState = new Map();
    for (const row of counts) {
      const cnt = Number(row.cnt) || 0;
      const current = majorityByState.get(row.stateId);
      if (!current || cnt > current.projectCount) {
        majorityByState.set(row.stateId, {
          stateId: row.stateId,
          central_share: row.central_share,
          state_share: row.state_share,
          projectCount: cnt,
        });
      }
    }

    return res.status(200).json({
      status: "success",
      data: Array.from(majorityByState.values()),
    });
  } catch (error) {
    console.error("Internal API /states/majority-sharing-ratio Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during majority sharing ratio fetch",
    });
  }
});

// Route: GET /api/internal/districts
// Fetches all districts (used by FMS for SPARSH dashboard filters)
router.get("/districts", verifyServiceKey, async (req, res) => {
  try {
    const districts = await db.districts.findAll({ attributes: ["Id", "name", "stateId"] });
    return res.status(200).json({ status: "success", data: districts });
  } catch (error) {
    console.error("Internal API /districts Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during districts fetch",
    });
  }
});

// Route: POST /api/internal/cache/invalidate
// Clears dashboard and project caches after direct DB updates or bulk imports
router.post("/cache/invalidate", verifyServiceKey, async (req, res) => {
  try {
    const { invalidateDashboardCache, invalidateProjectCaches } = require("../utils/cacheInvalidation");
    const { projectId, scope = "all" } = req.body || {};

    if (scope === "dashboard") {
      await invalidateDashboardCache();
    } else {
      await invalidateProjectCaches(projectId || null);
    }

    return res.status(200).json({
      status: "success",
      message: "Cache invalidated",
    });
  } catch (error) {
    console.error("Internal API /cache/invalidate Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Failed to invalidate cache",
    });
  }
});

// QPR internal routes for FMS communication
const projectService = require("../services/projectService");

router.get("/qpr/units", verifyServiceKey, async (req, res) => {
  try {
    const actorId = req.query.actorId;
    const result = await projectService.getQprUnits(req.query, actorId);
    return res.status(200).json({ status: "success", data: result });
  } catch (error) {
    console.error("Internal API /qpr/units Error:", error.message);
    return res.status(500).json({ status: "error", message: error.message });
  }
});

router.get("/qpr/project-stats", verifyServiceKey, async (req, res) => {
  try {
    const actorId = req.query.actorId;
    const { data, pagination } = await projectService.getQprProjectStats(req.query, actorId);
    return res.status(200).json({ status: "success", data, pagination });
  } catch (error) {
    console.error("Internal API /qpr/project-stats Error:", error.message);
    return res.status(500).json({ status: "error", message: error.message });
  }
});

router.post("/qpr/save-drop", verifyServiceKey, async (req, res) => {
  try {
    const { unitIds, reasonForDrop, actorId } = req.body;
    await projectService.saveQprDrop(unitIds, reasonForDrop, actorId);
    return res.status(200).json({ status: "success", message: "Drop justification saved" });
  } catch (error) {
    console.error("Internal API /qpr/save-drop Error:", error.message);
    return res.status(500).json({ status: "error", message: error.message });
  }
});

router.post("/qpr/remove-drop", verifyServiceKey, async (req, res) => {
  try {
    const { unitId, actorId } = req.body;
    await projectService.removeQprDrop(unitId, actorId);
    return res.status(200).json({ status: "success", message: "Unit moved back to pending" });
  } catch (error) {
    console.error("Internal API /qpr/remove-drop Error:", error.message);
    return res.status(500).json({ status: "error", message: error.message });
  }
});

router.post("/qpr/upload-doc", verifyServiceKey, async (req, res) => {
  try {
    const { unitIds, signedDocName, actorId } = req.body;
    await projectService.uploadQprDropDoc(unitIds, signedDocName, actorId);
    return res.status(200).json({ status: "success", message: "Drop document uploaded" });
  } catch (error) {
    console.error("Internal API /qpr/upload-doc Error:", error.message);
    return res.status(500).json({ status: "error", message: error.message });
  }
});

router.post("/qpr/update-dropped-status", verifyServiceKey, async (req, res) => {
  try {
    const { unitIds, droppedUnit } = req.body;
    if (!Array.isArray(unitIds) || unitIds.length === 0 || droppedUnit === undefined) {
      return res.status(400).json({ status: "error", message: "unitIds (array) and droppedUnit (0 or 1) are required" });
    }
    await db.projectUnitDetails.update({ droppedUnit }, { where: { Id: unitIds } });
    await projectService.redistributeProjectUnitCosts(unitIds);
    return res.status(200).json({ status: "success", message: "Dropped unit status updated in PMS" });
  } catch (error) {
    console.error("Internal API /qpr/update-dropped-status Error:", error.message);
    return res.status(500).json({ status: "error", message: error.message });
  }
});

// Route: POST /api/internal/qpr/update-non-infra-dropped-status
// Non-infra QPR drop: adjusts noOfUnitsNotStarted, noOfUnitsWorkInProgress, and droppedUnit.
// On drop  (reverse=false): decrement NS first, then WIP with remainder; droppedUnit += dropCount
// On undo  (reverse=true):  decrement droppedUnit; restore back to NS first, remainder to WIP
router.post("/qpr/update-non-infra-dropped-status", verifyServiceKey, async (req, res) => {
  try {
    const { unitId, dropCount, reverse = false } = req.body;
    if (!unitId || !dropCount || typeof dropCount !== "number" || dropCount <= 0) {
      return res.status(400).json({
        status: "error",
        message: "unitId and dropCount (positive integer) are required",
      });
    }

    const unit = await db.projectUnitDetails.findOne({
      where: { Id: unitId },
      attributes: ["Id", "projectId", "noOfUnitsNotStarted", "noOfUnitsWorkInProgress", "droppedUnit"],
    });
    if (!unit) {
      return res.status(404).json({ status: "error", message: `Unit ${unitId} not found` });
    }

    const currentNS = parseInt(unit.noOfUnitsNotStarted ?? 0, 10);
    const currentWip = parseInt(unit.noOfUnitsWorkInProgress ?? 0, 10);
    const currentDropped = parseInt(unit.droppedUnit ?? 0, 10);

    // Fetch nUnits from the parent project to cap droppedUnit
    const project = await db.projects.findOne({
      where: { Id: unit.projectId },
      attributes: ["nUnits"],
    });
    const nUnits = parseInt(project?.nUnits ?? 0, 10);

    let newNS, newWip, newDropped;
    if (reverse) {
      // Restore: add back to NS first, remainder to WIP
      newNS = currentNS + dropCount;
      newWip = currentWip;
      newDropped = Math.max(0, currentDropped - dropCount);
    } else {
      // Validate: cannot drop more units than sanctioned
      if (nUnits > 0 && currentDropped + dropCount > nUnits) {
        return res.status(400).json({
          status: "error",
          message: `Cannot drop ${dropCount} units: already dropped ${currentDropped}, total sanctioned is ${nUnits}.`,
        });
      }
      // Drop: take from NS first, remainder from WIP
      const fromNS = Math.min(dropCount, currentNS);
      const fromWip = dropCount - fromNS;
      newNS = currentNS - fromNS;
      newWip = Math.max(0, currentWip - fromWip);
      newDropped = currentDropped + dropCount;
    }

    await db.projectUnitDetails.update(
      { noOfUnitsNotStarted: newNS, noOfUnitsWorkInProgress: newWip, droppedUnit: newDropped },
      { where: { Id: unitId } }
    );

    await projectService.redistributeProjectUnitCosts([unitId]);

    return res.status(200).json({
      status: "success",
      message: "Non-infra dropped unit status updated in PMS",
      data: { unitId, dropCount, reverse, noOfUnitsNotStarted: newNS, noOfUnitsWorkInProgress: newWip, droppedUnit: newDropped },
    });
  } catch (error) {
    console.error("Internal API /qpr/update-non-infra-dropped-status Error:", error.message);
    return res.status(500).json({ status: "error", message: error.message });
  }
});

// Route: GET /api/internal/mother-sanction
// Fetches the sum of amountAllocated for a state and financial year value (e.g. "2025-26")
router.get("/mother-sanction", verifyServiceKey, async (req, res) => {
  try {
    const { stateId, year } = req.query;
    if (!stateId || !year) {
      return res.status(400).json({ status: "error", message: "stateId and year are required" });
    }

    const fy = await db.financialYears.findOne({ where: { value: year } });
    if (!fy) {
      return res.status(200).json({ status: "success", totalAllocatedLakhs: 0 });
    }

    const totalAllocated = await db.motherSanction.sum("amountAllocated", {
      where: {
        stateId,
        financialYear: fy.Id,
      },
    });

    return res.status(200).json({
      status: "success",
      totalAllocatedLakhs: toNumber(totalAllocated),
    });
  } catch (error) {
    console.error("Internal API /mother-sanction Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during mother sanction fetch",
    });
  }
});

// Route: GET /api/internal/mother-sanction/list
// Fetches individual motherSanction rows (sanction number, release date,
// allocated amount, remaining balance) for a state + financial year value
// (e.g. "2025-26") — used by the SPARSH PAO letter's Mother Sanction table,
// unlike GET /mother-sanction above which only returns the aggregate sum.
router.get("/mother-sanction/list", verifyServiceKey, async (req, res) => {
  try {
    const { stateId, year } = req.query;
    if (!stateId || !year) {
      return res.status(400).json({ status: "error", message: "stateId and year are required" });
    }

    const fy = await db.financialYears.findOne({ where: { value: year } });
    if (!fy) {
      return res.status(200).json({ status: "success", data: [] });
    }

    const rows = await db.motherSanction.findAll({
      where: { stateId, financialYear: fy.Id },
      // Restricted to columns that actually exist — the model declares a
      // "remarks" column the table doesn't have (pre-existing schema drift).
      attributes: ["Id", "sanctionNumber", "releaseDate", "amountAllocated", "amountRemaining"],
      order: [["releaseDate", "ASC"]],
    });

    return res.status(200).json({
      status: "success",
      data: rows.map((r) => r.get({ plain: true })),
    });
  } catch (error) {
    console.error("Internal API /mother-sanction/list Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during mother sanction list fetch",
    });
  }
});

// Route: GET /api/internal/stateReleaseForStateAndFy
// Sum + matching rows of stateRelease for stateId + financialYearId
router.get("/stateReleaseForStateAndFy", verifyServiceKey, async (req, res) => {
  try {
    const { stateId, financialYearId } = req.query;
    if (!stateId || !financialYearId) {
      return res.status(400).json({
        status: "error",
        message: "stateId and financialYearId are required",
      });
    }

    const rows = await db.stateRelease.findAll({
      where: {
        stateId,
        financialYear: financialYearId,
      },
      order: [["releaseDate", "ASC"]],
      raw: true,
    });
    const sum = toNumber(rows.reduce((acc, row) => add(acc, row.amount), D(0)));

    return res.status(200).json({
      status: "success",
      sum,
      rows,
    });
  } catch (error) {
    console.error("Internal API /stateReleaseForStateAndFy Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during state release sum fetch",
    });
  }
});

// Route: GET /api/internal/centralReleaseForStateAndFy
// Sum + matching rows of cgoCentralRelease for (stateId|cgoId) + financialYearId.
// Rows have exactly one of stateId/cgoId set.
router.get("/centralReleaseForStateAndFy", verifyServiceKey, async (req, res) => {
  try {
    const { stateId, cgoId, financialYearId } = req.query;
    if (!financialYearId || !!stateId === !!cgoId) {
      return res.status(400).json({
        status: "error",
        message: "Exactly one of stateId or cgoId is required, along with financialYearId",
      });
    }

    const rows = await db.cgoCentralRelease.findAll({
      where: {
        financialYear: financialYearId,
        ...(stateId ? { stateId } : { cgoId }),
      },
      order: [["releaseDate", "ASC"]],
      raw: true,
    });
    const sum = toNumber(rows.reduce((acc, row) => add(acc, row.amount), D(0)));

    return res.status(200).json({
      status: "success",
      sum,
      rows,
    });
  } catch (error) {
    console.error("Internal API /centralReleaseForStateAndFy Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during central release sum fetch",
    });
  }
});

// Route: GET /api/internal/interestRemitForStateAndFy
// Sum + matching rows of interestRemit for (stateId|cgoId) + financialYearId where status is APPROVED
router.get("/interestRemitForStateAndFy", verifyServiceKey, async (req, res) => {
  try {
    const { stateId, cgoId, financialYearId } = req.query;
    if (!financialYearId || !!stateId === !!cgoId) {
      return res.status(400).json({
        status: "error",
        message: "Exactly one of stateId or cgoId is required, along with financialYearId",
      });
    }

    const approvedStatus = await db.refStatuses.findOne({
      where: { name: "APPROVED" },
      attributes: ["Id"],
    });
    if (!approvedStatus) {
      return res.status(200).json({ status: "success", sum: 0, rows: [] });
    }

    const rows = await db.interestRemit.findAll({
      where: {
        financialYear: financialYearId,
        status: approvedStatus.Id,
        ...(stateId ? { stateId } : { cgoId }),
      },
      order: [["remittanceDate", "ASC"]],
      raw: true,
    });
    const sum = toNumber(rows.reduce((acc, row) => add(acc, row.amount), D(0)));

    return res.status(200).json({
      status: "success",
      sum,
      rows,
    });
  } catch (error) {
    console.error("Internal API /interestRemitForStateAndFy Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during interest remit sum fetch",
    });
  }
});

// Route: GET /api/internal/getCfiReturnsSumForStateAndFy
// Sum + matching rows of cfiReturns for (stateId|cgoId) + financialYearId
router.get("/getCfiReturnsSumForStateAndFy", verifyServiceKey, async (req, res) => {
  try {
    const { stateId, cgoId, financialYearId } = req.query;
    if (!financialYearId || !!stateId === !!cgoId) {
      return res.status(400).json({
        status: "error",
        message: "Exactly one of stateId or cgoId is required, along with financialYearId",
      });
    }

    const rows = await db.cfiReturns.findAll({
      where: {
        financialYear: financialYearId,
        ...(stateId ? { stateId } : { cgoId }),
      },
      order: [["returnDate", "ASC"]],
      raw: true,
    });
    const sum = toNumber(rows.reduce((acc, row) => add(acc, row.amount), D(0)));

    return res.status(200).json({
      status: "success",
      sum,
      rows,
    });
  } catch (error) {
    console.error("Internal API /getCfiReturnsSumForStateAndFy Error:", error.message);
    return res.status(500).json({
      status: "error",
      message: "Internal server error during cfi returns sum fetch",
    });
  }
});

// Route: GET /api/internal/projects/:projectId/administrative-sanctions
// Returns all administrative sanctions for a project (used by FMS voucher validation)
router.get("/projects/:projectId/administrative-sanctions", verifyServiceKey, async (req, res) => {
  try {
    const { projectId } = req.params;
    const sanctions = await db.administrativeSanctions.findAll({
      where: { projectId },
      attributes: ["Id", "sanctionNumber", "sanctionDate", "sanctionAmount", "allocatedAmount", "year", "statusRelease"],
      order: [["sanctionDate", "DESC"]],
    });
    return res.status(200).json({ status: "success", data: sanctions });
  } catch (error) {
    console.error("Internal API /projects/:projectId/administrative-sanctions Error:", error.message);
    return res.status(500).json({ status: "error", message: "Internal server error" });
  }
});

// Route: PATCH /api/internal/projects/:projectId/budget-head
// Sets stateBudgetHead (PFMS budget allocation head code) on projectFinancialDetails.
// Called by admin tooling or FMS payment-file setup to record the budget head code.
router.patch("/projects/:projectId/budget-head", verifyServiceKey, async (req, res) => {
  try {
    const { projectId } = req.params;
    const { stateBudgetHead, updatedBy } = req.body || {};

    if (!stateBudgetHead || typeof stateBudgetHead !== "string") {
      return res.status(400).json({
        status: "error",
        statusMessage: "stateBudgetHead is required and must be a string",
      });
    }

    const project = await db.projects.findOne({
      where: {
        [db.Sequelize.Op.or]: [{ Id: projectId }, { projectUniqueId: projectId }],
      },
      attributes: ["Id"],
    });
    if (!project) {
      return res.status(404).json({ status: "error", statusMessage: "Project not found" });
    }

    const [count] = await db.projectFinancialDetails.update(
      { stateBudgetHead, updatedBy: updatedBy || null },
      { where: { projectId: project.Id } }
    );
    if (count === 0) {
      return res.status(404).json({
        status: "error",
        statusMessage: "Project financial details not found",
      });
    }

    const { invalidateProjectCaches } = require("../utils/cacheInvalidation");
    await invalidateProjectCaches(project.Id);

    return res.status(200).json({
      status: "success",
      data: { projectId: project.Id, stateBudgetHead },
    });
  } catch (error) {
    console.error("Internal API /projects/:projectId/budget-head Error:", error.message);
    return res.status(500).json({
      status: "error",
      statusMessage: "Internal server error",
    });
  }
});

// Route: POST /api/internal/audit-logs
// FMS (and other services) can write into PMS auditLogs with the same payload
// shape as utils/auditLogger.auditLog(action, details).
router.post("/audit-logs", verifyServiceKey, async (req, res) => {
  try {
    const body = req.body || {};
    const { action, details } = body;

    if (!action || typeof action !== "string" || !action.trim()) {
      return res.status(400).json({
        status: "error",
        message: "action is required",
      });
    }

    // Accept either flat body fields or nested { action, details: {...} }
    let detailsPayload =
      details && typeof details === "object" && !Array.isArray(details)
        ? { ...details }
        : (() => {
            const { action: _a, details: _d, ...rest } = body;
            return rest;
          })();

    // If caller sends meta as its own object, flatten it into details so
    // auditLog's rest-spread stores a flat JSONB (not { meta: {...} }).
    if (
      detailsPayload.meta &&
      typeof detailsPayload.meta === "object" &&
      !Array.isArray(detailsPayload.meta)
    ) {
      const { meta, ...rest } = detailsPayload;
      detailsPayload = { ...rest, ...meta };
    }

    const { auditLog } = require("../utils/auditLogger");
    await auditLog(action.trim(), detailsPayload);

    return res.status(200).json({
      status: "success",
      message: "Audit log written",
    });
  } catch (error) {
    console.error("Internal API /audit-logs Error:", error.message);
    return res.status(500).json({
      status: "error",
      statusMessage: "Internal server error",
    });
  }
});

module.exports = router;



