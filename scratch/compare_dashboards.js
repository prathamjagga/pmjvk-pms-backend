const path = require("path");
const projectModelsPath = "c:/pmjvk-pms-backend/models";
const db = require(projectModelsPath);
const service = require("../services/dashboardService");

async function main() {
  console.log("Fetching original getPmjvkDashboard...");
  // Note: we want to execute the raw query in getPmjvkDashboard, so we pass filters without isMsdp or isNigrani
  const filters = { status: "All" };
  const original = await service.getPmjvkDashboard(filters);

  console.log("Fetching ORM getPmjvkLegacyDashboard...");
  // Note: our new refactored ORM function getPmjvkLegacyDashboard
  const orm = await service.getPmjvkLegacyDashboard(filters);

  console.log("Original totalProjects:", original.totalProjects, "ORM totalProjects:", orm.totalProjects);
  console.log("Original statusCounts:", original.statusCounts);
  console.log("ORM statusCounts:", orm.statusCounts);

  const keys = Object.keys(original);
  let mismatches = 0;
  for (const key of keys) {
    if (typeof original[key] === "object") {
      const origStr = JSON.stringify(original[key]);
      const ormStr = JSON.stringify(orm[key]);
      if (origStr !== ormStr) {
        console.log(`Mismatch on key: ${key}`);
        console.log("Original:", original[key]);
        console.log("ORM:", orm[key]);
        mismatches++;
      }
    } else {
      if (original[key] !== orm[key]) {
        console.log(`Mismatch on key: ${key}. Original: ${original[key]}, ORM: ${orm[key]}`);
        mismatches++;
      }
    }
  }

  if (mismatches === 0) {
    console.log("SUCCESS! Both functions returned identical results!");
  } else {
    console.log(`Found ${mismatches} mismatches.`);
  }
  process.exit(0);
}

main().catch(console.error);
