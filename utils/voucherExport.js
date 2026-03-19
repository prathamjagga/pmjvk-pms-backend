const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit-table');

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
    { header: "PFMIS ID", key: "pfmsId", width: 20, style: { alignment: { horizontal: "center" } } },
    { header: "Central UC", key: "centralUc", width: 15, style: { alignment: { horizontal: "right" } } },
    { header: "State UC", key: "stateUc", width: 15, style: { alignment: { horizontal: "right" } } },
    { header: "Created By", key: "createdBy", width: 25 },
    { header: "Expense", key: "expenseType", width: 20 },
    { header: "District Status", key: "districtStatus", width: 15, style: { alignment: { horizontal: "center" } } },
    { header: "State Status", key: "stateStatus", width: 15, style: { alignment: { horizontal: "center" } } },
    { header: "Ministry Status", key: "ministryStatus", width: 15, style: { alignment: { horizontal: "center" } } },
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
      amount: voucher.amount,
      pfmsId: voucher.pfmsId || "N/A",
      centralUc: voucher.project?.financialDetails?.totalCentralUcReceived || 0,
      stateUc: voucher.project?.financialDetails?.totalStateUcReceived || 0,
      createdBy: voucher.creator
        ? `${voucher.creator.firstName || ""} ${voucher.creator.lastName || ""}`.trim()
        : "N/A",
      expenseType: voucher.expenseType,
      districtStatus: districtStatus,
      stateStatus: stateStatus,
      ministryStatus: ministryStatus,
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
      .text(`Generated on: ${new Date().toLocaleString()}`, { align: "center" });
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
          width: 120,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
        },
        {
          label: "Amount",
          property: "amount",
          width: 50,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "right",
        },
        {
          label: "PFMIS ID",
          property: "pfmsId",
          width: 110,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "center",
        },
        {
          label: "Central UC",
          property: "centralUc",
          width: 60,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "right",
        },
        {
          label: "State UC",
          property: "stateUc",
          width: 60,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "right",
        },
        {
          label: "Created By",
          property: "createdBy",
          width: 90,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
        },
        {
          label: "State",
          property: "state",
          width: 90,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "center",
        },
        {
          label: "Status (Ministry)",
          property: "status",
          width: 80,
          headerColor: "#2c3e50",
          headerOpacity: 1,
          color: "#ffffff",
          align: "center",
        },
      ],
      datas: vouchers.map((v) => ({
        voucherNumber: v.voucherNumber || "",
        projectName: v.project?.projectName || "",
        amount: v.amount ? parseFloat(v.amount).toFixed(2) : "0.00",
        pfmsId: v.pfmsId || "N/A",
        centralUc: v.project?.financialDetails?.totalCentralUcReceived || 0,
        stateUc: v.project?.financialDetails?.totalStateUcReceived || 0,
        createdBy: v.creator
          ? `${v.creator.firstName || ""} ${v.creator.lastName || ""}`.trim()
          : "N/A",
        state: v.project?.district?.state?.name || "N/A",
        status: v.approvals?.find((a) => a.level === "L3")?.status || "N/A",
      })),
    };

    doc.table(table, {
      prepareHeader: () => doc.font("Helvetica-Bold").fontSize(9.5).fillColor("#ffffff"),
      prepareRow: (row, indexColumn, indexRow, rectRow, rectCell) => {
        doc.font("Helvetica").fontSize(8.5).fillColor("#000000");
      },
      padding: 5,
    });

    doc.end();
  });
}

module.exports = {
  generateVoucherExcel,
  generateVoucherPdf,
};
