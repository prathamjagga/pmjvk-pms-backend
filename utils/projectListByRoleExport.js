const { generateTabularExport } = require("./tabularExport");

const PROJECT_LIST_BY_ROLE_COLUMNS = [
  { header: "S.No.", key: "sno", width: 8, pdfWidth: 35 },
  { header: "Project ID", key: "projectId", width: 22, pdfWidth: 70 },
  { header: "State / UT", key: "stateName", width: 20, pdfWidth: 65 },
  { header: "District", key: "districtName", width: 20, pdfWidth: 65 },
  { header: "Block / Tehsil", key: "blockName", width: 20, pdfWidth: 70 },
  { header: "EC Number", key: "ecNumber", width: 18, pdfWidth: 60 },
  { header: "Sharing Ratio", key: "sharingRatio", width: 16, pdfWidth: 55 },
  { header: "Approval Year", key: "approvalYear", width: 16, pdfWidth: 60 },
  { header: "EC Meeting Date", key: "ecMeetingDate", width: 18, pdfWidth: 65 },
  { header: "AS Date", key: "asDate", width: 16, pdfWidth: 55 },
  { header: "Project Name", key: "projectName", width: 40, pdfWidth: 110 },
  { header: "Sector", key: "sectorName", width: 24, pdfWidth: 75 },
  { header: "PQ Project Type", key: "pqProjectType", width: 28, pdfWidth: 90 },
  { header: "Project Type", key: "projectType", width: 24, pdfWidth: 75 },
  { header: "Project Sub Type", key: "projectSubType", width: 24, pdfWidth: 75 },
  { header: "Total Cost", key: "totalCost", width: 18, pdfWidth: 65 },
  { header: "Unit Cost", key: "unitCost", width: 16, pdfWidth: 55 },
  { header: "Central Share", key: "centralShare", width: 18, pdfWidth: 65 },
  { header: "State Share", key: "stateShare", width: 18, pdfWidth: 65 },
  { header: "Total Central Release", key: "totalCentralRelease", width: 22, pdfWidth: 75 },
  { header: "Total State Release", key: "totalStateRelease", width: 20, pdfWidth: 70 },
  { header: "Number of Units", key: "numberOfUnits", width: 16, pdfWidth: 55 },
  { header: "Units Completed", key: "unitsCompleted", width: 16, pdfWidth: 55 },
  { header: "Units Dropped", key: "unitsDropped", width: 14, pdfWidth: 50 },
  { header: "Work In Progress Units", key: "workInProgressUnits", width: 22, pdfWidth: 75 },
  { header: "Units To Be Dropped", key: "unitsToBeDropped", width: 18, pdfWidth: 65 },
  { header: "Units Not Started", key: "unitsNotStarted", width: 18, pdfWidth: 65 },
  { header: "Total Central UC Received", key: "totalCentralUcReceived", width: 24, pdfWidth: 80 },
  { header: "Total Central Expenditure", key: "totalCentralExpenditure", width: 24, pdfWidth: 80 },
  { header: "Total Central Billed Amount", key: "totalCentralBilledAmount", width: 26, pdfWidth: 85 },
  { header: "Total Return to CFI", key: "totalReturnToCfi", width: 22, pdfWidth: 75 },
  { header: "Project Physical Status", key: "projectPhysicalStatus", width: 22, pdfWidth: 75 },
];

const UC_PAGE_PROJECT_LIST_COLUMNS = [
  { header: "Project Id", key: "projectId", width: 22, pdfWidth: 70 },
  { header: "State", key: "stateName", width: 20, pdfWidth: 65 },
  { header: "District", key: "districtName", width: 20, pdfWidth: 65 },
  { header: "Block", key: "blockName", width: 20, pdfWidth: 70 },
  { header: "Project Name", key: "projectName", width: 40, pdfWidth: 110 },
  { header: "Total Cost", key: "totalCost", width: 18, pdfWidth: 65 },
  { header: "Central Share", key: "centralShare", width: 18, pdfWidth: 65 },
  { header: "State Share", key: "stateShare", width: 18, pdfWidth: 65 },
  { header: "Total Central UC Received", key: "totalCentralUcReceived", width: 24, pdfWidth: 80 },
  { header: "Total Central Billed Amount", key: "totalCentralBilledAmount", width: 26, pdfWidth: 85 },
  { header: "Total Utilization", key: "totalUtilization", width: 20, pdfWidth: 70 },
  { header: "Utilization Pending", key: "utilizationPending", width: 22, pdfWidth: 75 },
];

async function generateProjectListByRoleExport(rows, format = "excel", { ucPage = false } = {}) {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const isUcPage = ucPage === true;
  return generateTabularExport({
    rows,
    columns: isUcPage ? UC_PAGE_PROJECT_LIST_COLUMNS : PROJECT_LIST_BY_ROLE_COLUMNS,
    format,
    baseFileName: isUcPage ? `project-uc-list-${dateStamp}` : `project-list-${dateStamp}`,
    sheetName: "Projects",
  });
}

module.exports = {
  generateProjectListByRoleExport,
};
