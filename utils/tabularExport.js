const { PassThrough } = require("stream");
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

const serializeRow = (row, columns) => {
  const serialized = {};
  for (const column of columns) {
    serialized[column.key] = formatCellValue(row[column.key]);
  }
  return serialized;
};

const serializeRows = (rows, columns) => rows.map((row) => serializeRow(row, columns));

// Streaming writer: each row is written and released as it is added. The in-memory
// Workbook kept every cell object until writeBuffer(), ~750 MB for a 20k-row export.
async function generateExcelBuffer(rows, columns, sheetName) {
  const stream = new PassThrough();
  const chunks = [];
  stream.on("data", (chunk) => chunks.push(chunk));
  const ended = new Promise((resolve, reject) => {
    stream.on("end", resolve);
    stream.on("error", reject);
  });

  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, useSharedStrings: true });
  const worksheet = workbook.addWorksheet(sheetName);
  worksheet.columns = columns.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width || 20,
  }));

  for (const row of rows) {
    worksheet.addRow(serializeRow(row, columns)).commit();
  }
  worksheet.commit();
  await workbook.commit();
  await ended;
  return Buffer.concat(chunks);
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
