require('dotenv').config();
const { Pool } = require('pg');
(async () => {
    const pool = new Pool({
        host: process.env.DBHOST || process.env.DB_HOST || 'localhost',
        port: Number(process.env.DBPORT || process.env.DB_PORT || 5432),
        user: process.env.DBUSERNAME || process.env.DB_USER || 'postgres',
        password: process.env.DBPASSWORD || process.env.DB_PASSWORD || '',
        database: process.env.DBNAME || process.env.DB_NAME || 'pmjvk',
    });
    try {
        const res = await pool.query(`SELECT column_name, data_type, character_maximum_length FROM information_schema.columns WHERE table_schema='public' AND table_name='users' ORDER BY ordinal_position`);
        console.log(JSON.stringify(res.rows, null, 2));
    } catch (err) {
        console.error(err);
    } finally {
        await pool.end();
    }
})();
