const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit-table');
const path = require('path');
const fs = require('fs');

/**
 * Formats an amount from Crore to Indian Rupees (INR) format.
 * @param {number|string} amountInCrore - The amount in Crores.
 * @param {boolean} forPdf - Whether the format is for PDF (uses 'Rs.' instead of '₹').
 * @returns {string} Formatted Indian Rupee string.
 */
function formatINR(amountInCrore, forPdf = false) {
  const amount = parseFloat(amountInCrore) || 0;
  const inRupees = amount * 1; // 1 Crore = 10^7
  if (forPdf) {
    return "Rs. " + new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(inRupees);
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(inRupees);
}

/**
 * Generates an Excel buffer for a list of vouchers.
 * @param {Array} vouchers - List of voucher objects with nested project/location data.
 * @returns {Promise<Buffer>} Excel file buffer.
 */
async function generateVoucherExcel(vouchers) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Vouchers");

  worksheet.columns = [
    { header: "Voucher Number", key: "voucherNumber", width: 20, style: { alignment: { horizontal: "center" } } },
    { header: "Project", key: "projectName", width: 35 },
    { header: "State", key: "stateName", width: 20 },
    { header: "District", key: "districtName", width: 20 },
    { header: "Block", key: "blockName", width: 20 },
    { header: "Amount", key: "amount", width: 15, style: { alignment: { horizontal: "right" } } },
    { header: "PFMS ID", key: "pfmsId", width: 20, style: { alignment: { horizontal: "center" } } },
    { header: "Central UC", key: "centralUc", width: 15, style: { alignment: { horizontal: "right" } } },
    { header: "State UC", key: "stateUc", width: 15, style: { alignment: { horizontal: "right" } } },
    { header: "Created By", key: "createdBy", width: 25 },
    { header: "Expense", key: "expenseType", width: 20 },
    { header: "District Status", key: "districtStatus", width: 15, style: { alignment: { horizontal: "center" } } },
    { header: "State Status", key: "stateStatus", width: 15, style: { alignment: { horizontal: "center" } } },
    { header: "Ministry Status", key: "ministryStatus", width: 15, style: { alignment: { horizontal: "center" } } },
    { header: "Remarks", key: "remarks", width: 30 },
    { header: "Created At", key: "createdAt", width: 22, style: { alignment: { horizontal: "center" } } },
    { header: "Updated At", key: "updatedAt", width: 22, style: { alignment: { horizontal: "center" } } },
  ];

  vouchers.forEach((voucher) => {
    const approvals = voucher.approvals || [];
    const districtStatus =
      approvals.find((a) => a.level === "L1")?.status || "N/A";
    const stateStatus =
      approvals.find((a) => a.level === "L2")?.status || "N/A";
    const ministryStatus =
      approvals.find((a) => a.level === "L3")?.status || "N/A";

    worksheet.addRow({
      voucherNumber: voucher.voucherNumber,
      projectName: voucher.project?.projectName || "N/A",
      stateName: voucher.project?.district?.state?.name || "N/A",
      districtName: voucher.project?.district?.name || "N/A",
      blockName: voucher.project?.unitDetails?.[0]?.block?.name || "N/A",
      amount: formatINR(voucher.amount),
      pfmsId: voucher.pfmsId || "N/A",
      centralUc: formatINR(voucher.project?.financialDetails?.totalCentralUcReceived || 0),
      stateUc: formatINR(voucher.project?.financialDetails?.totalStateUcReceived || 0),
      createdBy: voucher.creator ? voucher.creator.name : "N/A",
      expenseType: voucher.expenseType,
      districtStatus: districtStatus,
      stateStatus: stateStatus,
      ministryStatus: ministryStatus,
      remarks: voucher.status === 'Rejected' ? (approvals.find(a => a.status === 'Rejected' && a.remarks && !a.remarks.includes("Process terminated"))?.remarks || approvals.find(a => a.status === 'Rejected')?.remarks || "") : "",
      createdAt: voucher.createdAt
        ? new Date(voucher.createdAt).toLocaleString()
        : "N/A",
      updatedAt: voucher.updatedAt
        ? new Date(voucher.updatedAt).toLocaleString()
        : "N/A",
    });
  });

  // Header Styling
  const headerRow = worksheet.getRow(1);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF2C3E50" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });

  // Borders for all cells
  worksheet.eachRow((row) => {
    row.eachCell((cell) => {
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
    });
  });

  return await workbook.xlsx.writeBuffer();
}

async function generateSparshDashboardRecordsExcel(rows) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Sparsh Dashboard Records");

  worksheet.columns = [
    { header: "PFMS ID", key: "pfmsId", width: 22 },
    { header: "Project Name", key: "projectName", width: 30 },
    { header: "Project Unique ID", key: "projectUniqueId", width: 24 },
    { header: "State Name", key: "stateName", width: 24 },
    { header: "District Name", key: "districtName", width: 24 },
    { header: "Total Cost Approved", key: "totalCostApproved", width: 22 },
    { header: "Central Share Approved", key: "centralShareApproved", width: 22 },
    { header: "Total Central UC Received", key: "totalCentralUcReceived", width: 24 },
    { header: "Central UC Percent", key: "centralUcPercent", width: 18 },
    { header: "PFMS Bill Submission Date", key: "pfmsBillSubmnDate", width: 24 },
    { header: "Central Share", key: "centralShare", width: 18 },
    { header: "State Share", key: "stateShare", width: 18 },
    { header: "Bill Amount", key: "billAmount", width: 18 },
    { header: "Voucher Date", key: "voucherDate", width: 18 },
    { header: "Total Expenditure", key: "totalExpenditure", width: 20 },
    { header: "Utilization", key: "utilization", width: 16 },
    { header: "Remarks", key: "remarks", width: 30 },
    { header: "Current Bill Status", key: "currentBillStatus", width: 22 },
  ];

  rows.forEach((row) => {
    worksheet.addRow(row);
  });

  const headerRow = worksheet.getRow(1);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF2C3E50" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  });

  worksheet.eachRow((row) => {
    row.eachCell((cell) => {
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
    });
  });

  return await workbook.xlsx.writeBuffer();
}

/**
 * Generates a PDF buffer for a list of vouchers.
 * @param {Array} vouchers - List of voucher objects.
 * @returns {Promise<Buffer>} PDF file buffer.
 */
async function generateVoucherPdf(vouchers) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: "A4", layout: "landscape" });
    const buffers = [];

    doc.on("data", (chunk) => buffers.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(buffers)));
    doc.on("error", (err) => reject(err));

    // Government Header
    const logoPath = path.join(__dirname, '../assets/images/ashok_stambh.png');
    if (fs.existsSync(logoPath)) {
      doc.image(logoPath, doc.page.width / 2 - 40, 20, { width: 80 });
      doc.moveDown(5.5);
    }

    doc
      .fillColor("#000000")
      .font("Helvetica-Bold")
      .fontSize(16)
      .text("GOVERNMENT OF INDIA", { align: "center" });
    doc
      .fontSize(14)
      .text("Pradhan Mantri Jan Vikas Karyakram (PMJVK)", { align: "center" });
    doc.moveDown(0.5);
    doc
      .fontSize(12)
      .font("Helvetica")
      .text("Vouchers Report", { align: "center" });
    doc.moveDown(0.2);
    doc
      .fontSize(10)
      .text(`Generated on: ${new Date().toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase().replace(',', '')}`, { align: "center" });
    doc.moveDown(1.5);

    const table = {
      headers: [
        {
          label: "Voucher Number",
          property: "voucherNumber",
          width: 100,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "center",
        },
        {
          label: "Project",
          property: "projectName",
          width: 110,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
        },
        {
          label: "Amount",
          property: "amount",
          width: 110,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "right",
        },
        {
          label: "PFMS ID",
          property: "pfmsId",
          width: 80,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "center",
        },
        {
          label: "Central UC",
          property: "centralUc",
          width: 90,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "right",
        },
        {
          label: "State UC",
          property: "stateUc",
          width: 80,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "right",
        },
        {
          label: "Created By",
          property: "createdBy",
          width: 60,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
        },
        {
          label: "State",
          property: "state",
          width: 60,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "center",
        },
        {
          label: "Status (Ministry)",
          property: "status",
          width: 50,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "center",
        },
        {
          label: "Remarks",
          property: "remarks",
          width: 100,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
        },
      ],
      datas: vouchers.map((v) => {
        const approvals = v.approvals || [];
        const remarks = v.status === 'Rejected' ? (approvals.find(a => a.status === 'Rejected' && a.remarks && !a.remarks.includes("Process terminated"))?.remarks || approvals.find(a => a.status === 'Rejected')?.remarks || "") : "";
        
        return {
          voucherNumber: v.voucherNumber || "",
          projectName: v.project?.projectName || "",
          amount: formatINR(v.amount, true),
          pfmsId: v.pfmsId || "N/A",
          centralUc: formatINR(v.project?.financialDetails?.totalCentralUcReceived || 0, true),
          stateUc: formatINR(v.project?.financialDetails?.totalStateUcReceived || 0, true),
          createdBy: v.creator ? v.creator.name : "N/A",
          state: v.project?.district?.state?.name || "N/A",
          status: approvals?.find((a) => a.level === "L3")?.status || "N/A",
          remarks: remarks,
        };
      }),
    };

    doc.table(table, {
      prepareHeader: () => doc.font("Helvetica-Bold").fontSize(8).fillColor("#ffffff"),
      prepareRow: (row, indexColumn, indexRow, rectRow, rectCell) => {
        doc.font("Helvetica").fontSize(7.5).fillColor("#000000");
      },
      padding: 5,
    });

    doc.end();
  });
}

module.exports = {
  generateVoucherExcel,
  generateSparshDashboardRecordsExcel,
  generateVoucherPdf,
};
