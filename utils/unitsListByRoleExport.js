const { generateTabularExport } = require("./tabularExport");

const UNITS_LIST_BY_ROLE_COLUMNS = [
  { header: "S.No.", key: "sno", width: 8, pdfWidth: 35 },
  { header: "Unit Code", key: "unitCode", width: 20, pdfWidth: 70 },
  { header: "Unit Name", key: "titleOrProjectName", width: 35, pdfWidth: 100 },
  { header: "Unit Cost", key: "unitCost", width: 16, pdfWidth: 55 },
  { header: "PMJVK", key: "isPmjvk", width: 10, pdfWidth: 45 },
  { header: "PQ Project Type", key: "pqProjectTypeName", width: 28, pdfWidth: 90 },
  { header: "Project State", key: "projectState", width: 18, pdfWidth: 65 },
  { header: "Project District", key: "projectDistrict", width: 18, pdfWidth: 65 },
  { header: "Project Block", key: "projectBlock", width: 18, pdfWidth: 65 },
  { header: "Unit State", key: "unitState", width: 18, pdfWidth: 65 },
  { header: "Unit District", key: "unitDistrict", width: 18, pdfWidth: 65 },
  { header: "Unit Block", key: "unitBlock", width: 18, pdfWidth: 65 },
];

async function generateUnitsListByRoleExport(rows, format = "excel") {
  const dateStamp = new Date().toISOString().slice(0, 10);
  return generateTabularExport({
    rows,
    columns: UNITS_LIST_BY_ROLE_COLUMNS,
    format,
    baseFileName: `units-list-${dateStamp}`,
    sheetName: "Units",
  });
}

module.exports = {
  generateUnitsListByRoleExport,
};
