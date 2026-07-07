const { pool } = require("../db");

async function run() {
  try {
    const res = await pool.query('SELECT "Id", "username", "email", "phoneNumber" FROM "users"');
    let total = res.rows.length;
    let plaintextPhone = 0;
    let encryptedPhone = 0;
    let nullPhone = 0;

    for (const row of res.rows) {
      const phone = row.phoneNumber;
      if (phone === null || phone === undefined) {
        nullPhone++;
      } else if (phone.startsWith("eyJ")) {
        encryptedPhone++;
      } else {
        plaintextPhone++;
        console.log(`Plaintext phone: Id=${row.Id}, username=${row.username}, phone=${phone}`);
      }
    }

    console.log(`\nTotal users: ${total}`);
    console.log(`Encrypted phone: ${encryptedPhone}`);
    console.log(`Plaintext phone: ${plaintextPhone}`);
    console.log(`Null phone: ${nullPhone}`);
  } catch (err) {
    console.error(err);
  } finally {
    await pool.end();
  }
}

run();
