const { generateTabularExport } = require("./tabularExport");

const PROJECT_LIST_BY_ROLE_COLUMNS = [
  { header: "S.No.", key: "sno", width: 8, pdfWidth: 35 },
  { header: "Project ID", key: "projectId", width: 22, pdfWidth: 70 },
  { header: "Project Name", key: "projectName", width: 40, pdfWidth: 110 },
  { header: "State / UT", key: "stateName", width: 20, pdfWidth: 65 },
  { header: "District", key: "districtName", width: 20, pdfWidth: 65 },
  { header: "Block / Tehsil", key: "blockName", width: 20, pdfWidth: 70 },
  { header: "Sector", key: "sectorName", width: 24, pdfWidth: 75 },
  { header: "Total Project Cost", key: "totalProjectCost", width: 22, pdfWidth: 70 },
  { header: "Approval Year", key: "approvalYear", width: 16, pdfWidth: 60 },
  { header: "Physical Progress", key: "physicalProgress", width: 18, pdfWidth: 65 },
  { header: "Financial Progress", key: "financialProgress", width: 18, pdfWidth: 65 },
  { header: "Last Activity", key: "lastActivity", width: 24, pdfWidth: 80 },
];

async function generateProjectListByRoleExport(rows, format = "excel") {
  const dateStamp = new Date().toISOString().slice(0, 10);
  return generateTabularExport({
    rows,
    columns: PROJECT_LIST_BY_ROLE_COLUMNS,
    format,
    baseFileName: `project-list-${dateStamp}`,
    sheetName: "Projects",
  });
}

module.exports = {
  generateProjectListByRoleExport,
};
