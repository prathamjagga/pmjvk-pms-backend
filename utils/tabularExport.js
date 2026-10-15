const ExcelJS = require("exceljs");
const { Parser } = require("json2csv");
const { getExportFileMeta } = require("./exportFormat");
const { rowsToPdf } = require("./tablePdf");

const formatCellValue = (value) => {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    return value.toISOString();
  }
  return value;
};

const serializeRows = (rows, columns) =>
  rows.map((row) => {
    const serialized = {};
    for (const column of columns) {
      serialized[column.key] = formatCellValue(row[column.key]);
    }
    return serialized;
  });

async function generateExcelBuffer(rows, columns, sheetName) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(sheetName);
  worksheet.columns = columns.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width || 20,
  }));

  serializeRows(rows, columns).forEach((row) => worksheet.addRow(row));
  return workbook.xlsx.writeBuffer();
}

function generateCsvBuffer(rows, columns) {
  const serializedRows = serializeRows(rows, columns);
  const parser = new Parser({
    fields: columns.map((column) => ({
      label: column.header,
      value: column.key,
    })),
  });
  return Buffer.from(parser.parse(serializedRows), "utf8");
}

function generatePdfBuffer(title, rows, columns) {
  return rowsToPdf(title, columns, rows);
}

async function generateTabularExport({ rows, columns, format, baseFileName, sheetName }) {
  const meta = getExportFileMeta(format, baseFileName);
  let buffer;

  if (meta.format === "excel") {
    buffer = await generateExcelBuffer(rows, columns, sheetName);
  } else if (meta.format === "csv") {
    buffer = generateCsvBuffer(rows, columns);
  } else {
    buffer = generatePdfBuffer(sheetName, rows, columns);
  }

  return {
    buffer,
    contentType: meta.contentType,
    fileName: meta.fileName,
  };
}

module.exports = {
  generateTabularExport,
};
