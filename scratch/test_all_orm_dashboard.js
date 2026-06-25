const db = require("../models");
const service = require("../services/dashboardService");

async function runTest(name, fn, args = []) {
  console.log(`Running ${name}...`);
  try {
    const start = Date.now();
    const result = await fn(...args);
    const duration = Date.now() - start;
    console.log(`  Success! Duration: ${duration}ms`);
    if (result && typeof result === "object") {
      if (Array.isArray(result)) {
        console.log(`  Returned array with ${result.length} items`);
      } else {
        const keys = Object.keys(result);
        console.log(`  Returned object with keys: [${keys.join(", ")}]`);
      }
    } else {
      console.log(`  Returned value: ${result}`);
    }
  } catch (err) {
    console.error(`  FAILED:`, err);
  }
}

async function main() {
  console.log("=== STARTING PMS DASHBOARD SERVICE TEST ===");
  
  await runTest("getDashboard", service.getDashboard);
  await runTest("getFinancialSummary", service.getFinancialSummary);
  await runTest("getProjectTypeStateSummary", service.getProjectTypeStateSummary);
  await runTest("getHomepageData", service.getHomepageData);
  
  const filters = { status: "All" };
  await runTest("getPmjvkDashboard", service.getPmjvkDashboard, [filters]);
  await runTest("getPmjvkDashboardSectorWise", service.getPmjvkDashboardSectorWise, [filters]);
  await runTest("getPmjvkDashboardProjectUnitsPaginated", service.getPmjvkDashboardProjectUnitsPaginated, [{ ...filters, page: 1, limit: 10 }]);
  await runTest("getPmjvkDashboardHeaderData", service.getPmjvkDashboardHeaderData, [filters]);
  await runTest("getPmjvkStatewiseStatusCounts", service.getPmjvkStatewiseStatusCounts, [filters]);
  await runTest("getPmjvkDistrictwiseStatusCounts", service.getPmjvkDistrictwiseStatusCounts, [filters]);
  await runTest("getPmjvkYearwiseStatusCounts", service.getPmjvkYearwiseStatusCounts, [filters]);
  await runTest("getPmjvkStatewiseAspirationalBlockCounts", service.getPmjvkStatewiseAspirationalBlockCounts);
  
  const geoFilters = { stateId: "5eeded98f366485" }; // passing a valid string stateId
  await runTest("getPmjvkStatewiseGeotaggedBreakdown", service.getPmjvkStatewiseGeotaggedBreakdown, [geoFilters]);
  await runTest("getPmjvkDistrictwiseGeotaggedBreakdown", service.getPmjvkDistrictwiseGeotaggedBreakdown, [geoFilters]);
  
  await runTest("getPmjvkYearwiseUcStatus", service.getPmjvkYearwiseUcStatus, [filters]);

  console.log("=== TEST SUITE COMPLETED ===");
  process.exit(0);
}

main().catch(err => {
  console.error("Unhandle exception:", err);
  process.exit(1);
});
