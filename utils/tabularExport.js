const ExcelJS = require("exceljs");
const { Parser } = require("json2csv");
const PDFDocument = require("pdfkit-table");
const { getExportFileMeta } = require("./exportFormat");

const PDF_MARGIN = 40;
const PDF_CELL_PADDING = 4;
const PDF_BODY_FONT_SIZE = 7;
const PDF_HEADER_FONT_SIZE = 7;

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

const resolvePdfColumnWidths = (availableWidth, columns) => {
  const baseWidths = columns.map((column) => column.pdfWidth || 60);
  const totalBaseWidth = baseWidths.reduce((sum, width) => sum + width, 0);
  const scale = totalBaseWidth > availableWidth ? availableWidth / totalBaseWidth : 1;
  return baseWidths.map((width) => Math.floor(width * scale));
};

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

async function generatePdfBuffer(rows, columns) {
  const doc = new PDFDocument({
    margin: PDF_MARGIN,
    size: "A4",
    layout: "landscape",
  });

  const availableWidth =
    doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const colWidths = resolvePdfColumnWidths(availableWidth, columns);
  const serializedRows = serializeRows(rows, columns);

  await doc.table(
    {
      headers: columns.map((column, index) => ({
        label: column.header,
        property: column.key,
        width: colWidths[index],
        align: "left",
        headerAlign: "left",
      })),
      datas: serializedRows,
    },
    {
      width: colWidths.reduce((sum, width) => sum + width, 0),
      columnsSize: colWidths,
      columnSpacing: 0,
      padding: [PDF_CELL_PADDING, PDF_CELL_PADDING, PDF_CELL_PADDING, PDF_CELL_PADDING],
      prepareHeader: () =>
        doc.font("Helvetica-Bold").fontSize(PDF_HEADER_FONT_SIZE).fillColor("#000000"),
      prepareRow: () =>
        doc.font("Helvetica").fontSize(PDF_BODY_FONT_SIZE).fillColor("#000000"),
    }
  );

  return new Promise((resolve, reject) => {
    const buffers = [];
    doc.on("data", (chunk) => buffers.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(buffers)));
    doc.on("error", (err) => reject(err));
    doc.end();
  });
}

async function generateTabularExport({ rows, columns, format, baseFileName, sheetName }) {
  const meta = getExportFileMeta(format, baseFileName);
  let buffer;

  if (meta.format === "excel") {
    buffer = await generateExcelBuffer(rows, columns, sheetName);
  } else if (meta.format === "csv") {
    buffer = generateCsvBuffer(rows, columns);
  } else {
    buffer = await generatePdfBuffer(rows, columns);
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
