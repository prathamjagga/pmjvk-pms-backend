require("dotenv").config();
const db = require("../models");

(async () => {
  const [rows] = await db.sequelize.query(
    `SELECT "Id", "roleId", "stateId", "districtId", "isActive" FROM users WHERE "Id" = :id`,
    { replacements: { id: "fiwnplo28evuqzn" } }
  );
  console.log("localUserRows", rows);
  const count = await db.users.count();
  console.log("usersCount", count);
  await db.sequelize.close();
})().catch(async (e) => {
  console.error(e);
  try {
    await db.sequelize.close();
  } catch {}
  process.exit(1);
});
