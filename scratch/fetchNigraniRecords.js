const fs = require("fs");
const path = require("path");
const svc = require("../services/nigraniGeotagSyncService");

async function main() {
  console.log("Fetching all Nigrani records via SOAP (this can take a while)...");
  const records = await svc.fetchAllRecords({
    onPageFetched: ({ page, pageCount, total }) => {
      console.log(`page ${page}: +${pageCount} records (total ${total})`);
    },
  });
  const outPath = path.join(__dirname, "nigraniRecords.json");
  fs.writeFileSync(outPath, JSON.stringify(records));
  console.log(`Saved ${records.length} records to ${outPath}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Fetch failed:", err);
    process.exit(1);
  });
