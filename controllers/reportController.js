"use strict";
const reportService = require("../services/reportService");
const { generateTabularExport } = require("../utils/tabularExport");
const { resFound, resServerError } = require("../utils/response");

const resolveActorId = (req) => req?.user?.userId || req?.user?.id || null;

const sendExportResponse = (res, result) => {
  res.setHeader("Content-Type", result.contentType);
  res.setHeader("Content-Disposition", `attachment; filename="${result.fileName}"`);
  return res.send(result.buffer);
};

async function getCustomReport(req, res) {
  try {
    const actorId = resolveActorId(req);
    const { page, limit, format, ...filters } = req.query;
    const exportCsv = String(format || "").toLowerCase() === "csv";

    if (exportCsv) {
      const { rows, columns } = await reportService.getReport(actorId, filters, 1, 0, true);
      const result = await generateTabularExport({
        rows, columns, format: "csv",
        baseFileName: `pmjvk-${filters.reportType || "physicalFinancial"}`,
        sheetName: "Report",
      });
      return sendExportResponse(res, result);
    }

    const report = await reportService.getReport(actorId, filters, page, limit, false);
    return resFound(res, report);
  } catch (error) {
    return resServerError(res, error);
  }
}

module.exports = { getCustomReport };
