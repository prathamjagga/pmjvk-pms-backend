const { once } = require("events");
const ExcelJS = require("exceljs");
const { generateTabularExport } = require("./tabularExport");
const { getExportFileMeta } = require("./exportFormat");

const NIGRANI_PROJECT_UNITS_COLUMNS = [
  { header: "Unit ID", key: "unitId", width: 22 },
  { header: "State", key: "stateName", width: 20 },
  { header: "District", key: "districtName", width: 20 },
  { header: "Block", key: "blockName", width: 20 },
  { header: "Sector", key: "sectorName", width: 24 },
  { header: "Project Type", key: "projectTypeName", width: 24 },
  { header: "CGO", key: "cgoName", width: 24 },
  { header: "Unit Name", key: "unitName", width: 36 },
  { header: "Project Name", key: "projectName", width: 36 },
  { header: "Unit Cost", key: "unitCost", width: 16 },
  { header: "Year Approval", key: "yearApproval", width: 16 },
  { header: "Latitude", key: "lat", width: 16 },
  { header: "Longitude", key: "lng", width: 16 },
  { header: "Geo Tagged", key: "geoTagged", width: 14 },
  { header: "First Image Upload Date", key: "firstImageUploadDate", width: 28 },
  { header: "First Video Upload Date", key: "firstVideoUploadDate", width: 28 },
  { header: "Functional Status", key: "functionalStatus", width: 18 },
  { header: "Current Status", key: "currentStatus", width: 18 },
];

const NIGRANI_STATUS_LABELS = {
  notStarted: "Not Started",
  wip: "Work in Progress",
  new: "New",
  completed: "Completed",
};

const formatFunctionalStatus = (isFunctional) => (isFunctional ? "Yes" : "No");

const formatCurrentStatus = (status) => {
  if (status == null || String(status).trim() === "") return "";
  return NIGRANI_STATUS_LABELS[String(status).trim()] ?? status;
};

const toExportRow = (unit, cgoName) => ({
  unitId: unit?.unitId ?? "",
  stateName: unit?.state?.name ?? "",
  districtName: unit?.district?.name ?? "",
  blockName: unit?.block?.name ?? "",
  sectorName: unit?.project?.sector?.name ?? "",
  projectTypeName: unit?.project?.projectType?.name ?? "",
  cgoName: cgoName ?? "",
  unitName: unit?.titleOrProjectName ?? "",
  projectName: unit?.project?.projectName ?? "",
  unitCost: unit?.unitCost ?? "",
  yearApproval: unit?.project?.yearApproval?.value ?? "",
  lat: unit?.lat ?? "",
  lng: unit?.lng ?? "",
  geoTagged: unit?.isGeoTagged ? "yes" : "no",
  firstImageUploadDate: unit?.firstImageUploadDate ?? "",
  firstVideoUploadDate: unit?.firstVideoUploadDate ?? "",
  functionalStatus: formatFunctionalStatus(unit?.isFunctional),
  currentStatus: formatCurrentStatus(unit?.nigraniCurrentStatus),
});

async function generateNigraniDashboardUnitsExport({ unitsList = [], cgoUnitsList = [] } = {}) {
  const rows = [
    ...unitsList.map((unit) => toExportRow(unit, "State")),
    ...cgoUnitsList.map((unit) => toExportRow(unit, unit?.project?.cgo?.name ?? "")),
  ];
  const dateStamp = new Date().toISOString().slice(0, 10);
  return generateTabularExport({
    rows,
    columns: NIGRANI_PROJECT_UNITS_COLUMNS,
    format: "excel",
    baseFileName: `nigrani-project-units-${dateStamp}`,
    sheetName: "Units",
  });
}

/**
 * Streams the Nigrani units Excel straight to the HTTP response. forEachBatch(onBatch)
 * feeds units a batch at a time (see forEachNigraniExportUnitBatch); each row is written
 * and released as it comes, so memory stays flat however many units there are —
 * building the whole workbook in memory ran the backend out of heap.
 */
async function streamNigraniDashboardUnitsExport(res, forEachBatch) {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const meta = getExportFileMeta("excel", `nigrani-project-units-${dateStamp}`);
  res.setHeader("Content-Type", meta.contentType);
  res.setHeader("Content-Disposition", `attachment; filename="${meta.fileName}"`);

  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: res,
    useStyles: false,
    useSharedStrings: false,
  });
  const sheet = workbook.addWorksheet("Units");
  sheet.columns = NIGRANI_PROJECT_UNITS_COLUMNS.map(({ header, key, width }) => ({ header, key, width }));

  await forEachBatch(async (units, { isCgo }) => {
    for (const unit of units) {
      sheet.addRow(toExportRow(unit, isCgo ? unit?.project?.cgo?.name ?? "" : "State")).commit();
    }
    // Let a slow download catch up instead of buffering the file in memory
    if (res.writableNeedDrain) await once(res, "drain");
  });

  sheet.commit();
  await workbook.commit();
}

module.exports = {
  generateNigraniDashboardUnitsExport,
  streamNigraniDashboardUnitsExport,
};
