const EXPORT_FORMATS = ["excel", "csv", "pdf"];

const EXPORT_FORMAT_META = {
  excel: {
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension: "xlsx",
  },
  csv: {
    contentType: "text/csv; charset=utf-8",
    extension: "csv",
  },
  pdf: {
    contentType: "application/pdf",
    extension: "pdf",
  },
};

const normalizeExportFormat = (value) => {
  const resolved = String(value || "excel").toLowerCase().trim();
  if (!EXPORT_FORMATS.includes(resolved)) {
    const error = new Error(
      `Invalid exportFormat. Allowed values: ${EXPORT_FORMATS.join(", ")}`
    );
    error.statusCode = 400;
    throw error;
  }
  return resolved;
};

const getExportFileMeta = (format, baseFileName) => {
  const normalizedFormat = normalizeExportFormat(format);
  const meta = EXPORT_FORMAT_META[normalizedFormat];
  return {
    format: normalizedFormat,
    contentType: meta.contentType,
    extension: meta.extension,
    fileName: `${baseFileName}.${meta.extension}`,
  };
};

const formatExportDateTime = (value) => {
  if (value === null || value === undefined || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

module.exports = {
  EXPORT_FORMATS,
  normalizeExportFormat,
  getExportFileMeta,
  formatExportDateTime,
};
