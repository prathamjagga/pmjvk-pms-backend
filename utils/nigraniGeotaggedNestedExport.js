const ExcelJS = require("exceljs");
const { getExportFileMeta } = require("./exportFormat");

const EXCEL_MODES = new Set(["statewise", "statewide", "cgowise"]);
const HEADER_FILL = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF1B3A5F" },
};
const HEADER_FONT = {
  bold: true,
  color: { argb: "FFFFFFFF" },
  name: "Calibri",
  size: 11,
};
const HEADER_ALIGNMENT = {
  vertical: "middle",
  horizontal: "center",
  wrapText: true,
};

const parseNigraniNestedExcelMode = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }
  const mode = String(value).toLowerCase().trim();
  if (!EXCEL_MODES.has(mode)) {
    const error = new Error(
      "Invalid excel flag. Allowed values: statewise, cgowise"
    );
    error.statusCode = 400;
    throw error;
  }
  // Accept statewide as alias of statewise.
  return mode === "statewide" ? "statewise" : mode;
};

const pickExportRow = (row = {}) => {
  const geo = row.statusCounts?.geoTaggedStatusCounts || {};
  return {
    totalUnits: Number(row.total || 0),
    nonGeoTagged: Number(row.nonGeoTagged || 0),
    geoNotStarted: Number(geo["Not Started"] || 0),
    geoWip: Number(geo.WIP || 0),
    geoCompleted: Number(geo.Completed || 0),
    geoTotal: Number(row.geoTagged || 0),
    percentageGeoTagged: Number(row.percentageGeoTagged || 0),
  };
};

const applyHeaderCellStyle = (cell) => {
  cell.fill = HEADER_FILL;
  cell.font = HEADER_FONT;
  cell.alignment = HEADER_ALIGNMENT;
  cell.border = {
    top: { style: "thin", color: { argb: "FFFFFFFF" } },
    left: { style: "thin", color: { argb: "FFFFFFFF" } },
    bottom: { style: "thin", color: { argb: "FFFFFFFF" } },
    right: { style: "thin", color: { argb: "FFFFFFFF" } },
  };
};

/**
 * Two-row header matching the dashboard screenshot:
 * SNO | NAME | TOTAL UNITS | NON-GEO TAGGED | GEO TAGGED(4) | % OF GEOTAGGED
 */
const writeGroupedHeader = (worksheet, nameHeader) => {
  worksheet.columns = [
    { key: "sno", width: 16 },
    { key: "name", width: 36 },
    { key: "totalUnits", width: 14 },
    { key: "nonGeoTagged", width: 16 },
    { key: "geoNotStarted", width: 14 },
    { key: "geoWip", width: 18 },
    { key: "geoCompleted", width: 14 },
    { key: "geoTotal", width: 12 },
    { key: "percentageGeoTagged", width: 16 },
  ];

  const top = worksheet.getRow(1);
  top.values = [
    "SNO",
    nameHeader,
    "TOTAL UNITS",
    "NON-GEO TAGGED",
    "GEO TAGGED",
    "",
    "",
    "",
    "% OF GEOTAGGED",
  ];
  top.height = 22;

  const sub = worksheet.getRow(2);
  sub.values = [
    "",
    "",
    "",
    "",
    "NOT STARTED",
    "WORK IN PROGRESS",
    "COMPLETED",
    "TOTAL",
    "",
  ];
  sub.height = 22;

  worksheet.mergeCells(1, 1, 2, 1); // SNO
  worksheet.mergeCells(1, 2, 2, 2); // name
  worksheet.mergeCells(1, 3, 2, 3); // TOTAL UNITS
  worksheet.mergeCells(1, 4, 2, 4); // NON-GEO TAGGED
  worksheet.mergeCells(1, 5, 1, 8); // GEO TAGGED group
  worksheet.mergeCells(1, 9, 2, 9); // % OF GEOTAGGED

  for (let col = 1; col <= 9; col++) {
    applyHeaderCellStyle(top.getCell(col));
    applyHeaderCellStyle(sub.getCell(col));
  }
};

const addOutlinedRow = (
  worksheet,
  values,
  { outlineLevel = 0, hidden = false, bold = false } = {}
) => {
  const row = worksheet.addRow(values);
  row.outlineLevel = outlineLevel;
  if (hidden) row.hidden = true;
  if (bold) row.font = { bold: true };
  row.alignment = { vertical: "middle" };
  return row;
};

const hasFilterValue = (value) =>
  value !== undefined && value !== null && String(value).trim() !== "";

const collectDistricts = (stateWise = []) => {
  const districts = [];
  for (const state of stateWise) {
    for (const district of state.districtWise || []) {
      districts.push({ state, district });
    }
  }
  return districts;
};

const collectBlocks = (stateWise = []) => {
  const blocks = [];
  for (const state of stateWise) {
    for (const district of state.districtWise || []) {
      for (const block of district.blockWise || []) {
        blocks.push({ state, district, block });
      }
    }
  }
  return blocks;
};

async function buildStatewiseExcel(data = {}, filters = {}) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Statewise");
  writeGroupedHeader(worksheet, "STATE / DISTRICT / BLOCK");

  worksheet.properties.outlineProperties = {
    summaryBelow: false,
    summaryRight: false,
  };

  const hasBlockFilter = hasFilterValue(filters.blockId);
  const hasDistrictFilter = hasFilterValue(filters.districtId);
  // blockId (alone or with districtId) → only block rows
  // districtId only → district + nested blocks (no state rows)
  // neither → full state → district → block tree

  if (hasBlockFilter) {
    let blockIdx = 0;
    for (const { block } of collectBlocks(data.stateWise)) {
      blockIdx += 1;
      addOutlinedRow(
        worksheet,
        {
          sno: `B${blockIdx}`,
          name: block.blockName || "Unknown",
          ...pickExportRow(block),
        },
        { outlineLevel: 0, bold: true }
      );
    }
  } else if (hasDistrictFilter) {
    let districtIdx = 0;
    for (const { district } of collectDistricts(data.stateWise)) {
      districtIdx += 1;
      const districtSno = `D${districtIdx}`;
      addOutlinedRow(
        worksheet,
        {
          sno: districtSno,
          name: district.districtName || "Unknown",
          ...pickExportRow(district),
        },
        { outlineLevel: 0, bold: true }
      );

      let blockIdx = 0;
      for (const block of district.blockWise || []) {
        blockIdx += 1;
        addOutlinedRow(
          worksheet,
          {
            sno: `${districtSno}/B${blockIdx}`,
            name: block.blockName || "Unknown",
            ...pickExportRow(block),
          },
          { outlineLevel: 1, hidden: true }
        );
      }
    }
  } else {
    let stateIdx = 0;
    for (const state of data.stateWise || []) {
      stateIdx += 1;
      const stateSno = `S${stateIdx}`;
      addOutlinedRow(
        worksheet,
        {
          sno: stateSno,
          name: state.stateName || "",
          ...pickExportRow(state),
        },
        { outlineLevel: 0, bold: true }
      );

      let districtIdx = 0;
      for (const district of state.districtWise || []) {
        districtIdx += 1;
        const districtSno = `${stateSno}/D${districtIdx}`;
        addOutlinedRow(
          worksheet,
          {
            sno: districtSno,
            name: district.districtName || "Unknown",
            ...pickExportRow(district),
          },
          { outlineLevel: 1, hidden: true }
        );

        let blockIdx = 0;
        for (const block of district.blockWise || []) {
          blockIdx += 1;
          addOutlinedRow(
            worksheet,
            {
              sno: `${districtSno}/B${blockIdx}`,
              name: block.blockName || "Unknown",
              ...pickExportRow(block),
            },
            { outlineLevel: 2, hidden: true }
          );
        }
      }
    }
  }

  worksheet.properties.outlineLevelRow = 0;

  const meta = getExportFileMeta(
    "excel",
    "nigrani-statewise-districtwise-blockwise-geotagged"
  );
  return {
    isExport: true,
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    contentType: meta.contentType,
    fileName: meta.fileName,
  };
}

async function buildCgowiseExcel(data = {}) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("CGO Wise");
  writeGroupedHeader(worksheet, "ORGANIZATION");

  let idx = 0;
  for (const row of data.cgoWise || []) {
    idx += 1;
    worksheet.addRow({
      sno: `C${idx}`,
      name: row.organization || "Unknown",
      ...pickExportRow(row),
    });
  }

  const meta = getExportFileMeta("excel", "nigrani-cgowise-geotagged");
  return {
    isExport: true,
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    contentType: meta.contentType,
    fileName: meta.fileName,
  };
}

async function buildNigraniNestedGeotaggedExcel(data, mode, filters = {}) {
  if (mode === "cgowise") return buildCgowiseExcel(data);
  return buildStatewiseExcel(data, filters);
}

module.exports = {
  parseNigraniNestedExcelMode,
  buildNigraniNestedGeotaggedExcel,
};
