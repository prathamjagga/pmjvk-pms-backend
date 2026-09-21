"use strict";
require("dotenv").config();
const db = require("../models");

(async () => {
  const indexes = await db.sequelize.query(
    `
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE tablename = 'userProjects'
      AND (indexname ILIKE '%userid%' OR indexdef ILIKE '%userId%')
    ORDER BY indexname
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("indexes:", JSON.stringify(indexes, null, 2));

  const cons = await db.sequelize.query(
    `
    SELECT conname, pg_get_constraintdef(c.oid) AS def
    FROM pg_constraint c
    WHERE c.conrelid = '"userProjects"'::regclass
      AND c.contype IN ('u', 'x')
    `,
    { type: db.Sequelize.QueryTypes.SELECT }
  );
  console.log("constraints:", JSON.stringify(cons, null, 2));

  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
