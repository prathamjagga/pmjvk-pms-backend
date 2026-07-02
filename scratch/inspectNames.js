const { pool } = require("../db");

async function run() {
  try {
    const res = await pool.query('SELECT u."Id", u."username", r."name" as "role" FROM "users" u JOIN "roles" r ON u."roleId" = r."Id" WHERE r."name" = \'Admin\' LIMIT 1');
    console.log("Admin user in DB:");
    console.log(JSON.stringify(res.rows, null, 2));
  } catch (err) {
    console.error(err);
  } finally {
    await pool.end();
  }
}

run();
