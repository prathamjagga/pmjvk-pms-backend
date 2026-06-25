const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../services/dashboardService.js');
const content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

// Find all defined constants/functions and their line numbers
const constRegex = /^(?:const|let|var)\s+([a-zA-Z0-9_]+)\s*=/gm;
let match;
const defined = [];
while ((match = constRegex.exec(content)) !== null) {
  // Find line number
  const index = match.index;
  const lineNo = content.slice(0, index).split('\n').length;
  defined.push({ name: match[1], startLine: lineNo });
}

// Find end line for each (approx: until the next defined starts, or end of file)
for (let i = 0; i < defined.length; i++) {
  const nextLine = (i + 1 < defined.length) ? defined[i+1].startLine - 1 : lines.length;
  defined[i].endLine = nextLine;
}

// Determine usage
const unusedList = new Set([
  "PMJVK_PROJECT_ALIAS",
  "getPmjvkNotDeletedUnitCondition",
  "getPmjvkBaseFromSql",
  "getPmjvkDroppedUnitsExpr",
  "getPmjvkStatusCountSelectSql",
  "getPmjvkMatchedUnitCountSql",
  "getPmjvkPrimaryUnitJoinSql",
  "getPmjvkGeoAggregatedProjectJoinSql",
  "getPmjvkBaseUnitJoinsSql",
  "reducePmjvkAggregatedStatusOverall",
  "PMJVK_APPROVED_REF_STATUS_ID",
  "getPmjvkMsdpUcCertificateJoinSql",
  "getPmjvkMsdpUcCertificateExistsCondition",
  "getPmjvkUcFinancialSelectSql",
  "mapPmjvkUcFinancialFields",
  "reducePmjvkUcFinancialOverall",
  "buildPmjvkAggregatedGeoProjectJoinFilter",
  "getPmjvkMajorInitiativeTypeIdMap",
  "getPmjvkGreaterThan150CrJoinCondition",
  "buildPmjvkDashboardCaseMatchGroups",
  "mapPmjvkUnitListItem",
  "getPmjvkProjectFinancialJoinSql",
  "mapPmjvkStatusCountsRow",
  "getPmjvkCompletedUnitsSumSql",
  "mapPmjvkSpecialStatusCountsRow",
  "mapPmjvkSectorWiseProgress",
  "mergePmjvkSectorWiseResults",
  "pmjvkWhereClauseToExistsAnd",
  "buildPmjvkLegacyActiveFilters",
  "buildNigraniLegacyActiveFilters",
  "mergeStatewiseResults"
]);

defined.forEach(d => {
  d.unused = unusedList.has(d.name);
});

console.log(JSON.stringify(defined.filter(d => d.unused), null, 2));
process.exit(0);
