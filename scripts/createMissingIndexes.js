require("dotenv").config();

const db = require("../models");
const INDEXES = require("./createMissingIndexes.indexes.json");

// The production DB had only primary/unique keys: none of the lookup indexes the dashboard
// queries rely on (projectUnitDetails."projectId", projects."legacyId",
// msdp_uc_certificate.pmjvk_uc_legacy_id, fmsSparshBill."projectId", ...). Every join became
// a full table scan per row, so dashboard APIs took minutes and hit the statement timeout.
// This creates each index from the reference list (taken from a DB where the dashboards are
// fast) that the connected DB is missing. It only creates, never drops.
//
//   node scripts/createMissingIndexes.js           # dry run: list what is missing
//   node scripts/createMissingIndexes.js --apply   # create them, one at a time
//
// --apply uses CREATE INDEX CONCURRENTLY, so tables stay readable and writable while each
// index builds. An index whose table or columns don't exist here is skipped and reported.

const APPLY = process.argv.includes("--apply");

const toConcurrent = (def) =>
  def.replace(/^CREATE INDEX /, "CREATE INDEX CONCURRENTLY IF NOT EXISTS ");

const run = async () => {
  const existing = await db.sequelize.query(
    `SELECT schemaname, tablename, indexname FROM pg_indexes
     WHERE schemaname IN (:schemas)`,
    {
      replacements: { schemas: [...new Set(INDEXES.map((i) => i.schema))] },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
  const existingNames = new Set(existing.map((r) => `${r.schemaname}.${r.indexname}`));
  const tables = new Set(existing.map((r) => `${r.schemaname}.${r.tablename}`));

  const missing = INDEXES.filter((i) => !existingNames.has(`${i.schema}.${i.name}`));
  const noTable = missing.filter((i) => !tables.has(`${i.schema}.${i.table}`));
  const todo = missing.filter((i) => tables.has(`${i.schema}.${i.table}`));

  console.log(`Reference indexes: ${INDEXES.length}`);
  console.log(`Already present:   ${INDEXES.length - missing.length}`);
  console.log(`Table not here:    ${noTable.length} (skipped)`);
  console.log(`To create:         ${todo.length}`);
  for (const i of todo) console.log(`  ${i.schema}."${i.table}"  ${i.name}`);

  if (!APPLY) {
    console.log("\nDry run. Re-run with --apply to create them.");
    return;
  }

  const created = [];
  const failed = [];
  for (const i of todo) {
    const started = Date.now();
    try {
      await db.sequelize.query(toConcurrent(i.def));
      created.push(i);
      console.log(`  created ${i.name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    } catch (err) {
      failed.push({ ...i, error: err.message });
      console.log(`  FAILED  ${i.name}: ${err.message}`);
      // A failed CONCURRENTLY build leaves an INVALID index behind; remove it so a re-run retries.
      await db.sequelize
        .query(`DROP INDEX CONCURRENTLY IF EXISTS "${i.schema}"."${i.name}"`)
        .catch(() => {});
    }
  }

  // Fresh statistics so the planner uses the new indexes straight away.
  const touched = [...new Set(created.map((i) => `"${i.schema}"."${i.table}"`))];
  for (const t of touched) {
    await db.sequelize.query(`ANALYZE ${t}`).catch((err) =>
      console.log(`  ANALYZE ${t} failed: ${err.message}`)
    );
  }

  console.log(`\nCreated ${created.length}, failed ${failed.length}, analyzed ${touched.length} tables.`);
  if (failed.length) process.exitCode = 1;
};

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.sequelize.close());
