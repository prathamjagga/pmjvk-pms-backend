"use strict";

const { jsPDF } = require("jspdf");
const { autoTable } = require("jspdf-autotable");

function rowsToPdf(title, columns, rows) {
  const doc = new jsPDF({ orientation: "landscape", format: "a0", compress: true });
  doc.text(title, 14, 10);
  doc.text(`Generated on: ${new Date().toLocaleString("en-IN")}`, 14, 16);
  autoTable(doc, {
    startY: 20,
    head: [columns.map((column) => column.header)],
    body: rows.map((row) => columns.map((column) => String(row[column.key] ?? ""))),
    showHead: "everyPage",
  });
  return Buffer.from(doc.output("arraybuffer"));
}

module.exports = { rowsToPdf };
