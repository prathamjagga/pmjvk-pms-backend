const ExcelJS = require("exceljs");

async function generateProjectListByRoleExcel(rows) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Projects");

  worksheet.columns = [
    { header: "S.No.", key: "sno", width: 8 },
    { header: "Project ID", key: "projectId", width: 22 },
    { header: "Project Name", key: "projectName", width: 40 },
    { header: "State / UT", key: "stateName", width: 20 },
    { header: "District", key: "districtName", width: 20 },
    { header: "Block / Tehsil", key: "blockName", width: 20 },
    { header: "Sector", key: "sectorName", width: 24 },
    { header: "Total Project Cost", key: "totalProjectCost", width: 22 },
    { header: "Approval Year", key: "approvalYear", width: 16 },
    { header: "Physical Progress", key: "physicalProgress", width: 18 },
    { header: "Financial Progress", key: "financialProgress", width: 18 },
    { header: "Last Activity", key: "lastActivity", width: 24 },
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
      fgColor: { argb: "FF1F4E78" },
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

  return workbook.xlsx.writeBuffer();
}

module.exports = {
  generateProjectListByRoleExcel,
};
