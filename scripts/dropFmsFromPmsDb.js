"use strict";

const { Client } = require("pg");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

async function purgeFmsTablesFromPms() {
  const dbName = process.env.DBNAME || "pmjvk6";
  const config = {
    user: process.env.DBUSERNAME || "postgres",
    password: process.env.DBPASSWORD || "postgres",
    host: process.env.DBHOST || "localhost",
    port: process.env.DBPORT || 5432,
    database: dbName,
  };

  const client = new Client(config);

  // Tables that are FMS-specific and should NOT be in the PMS database
  const fmsTablesToDrop = new Set([
    "vouchers",
    "voucherApprovals",
    "voucherDeductions",
    "voucherQueryLogs",
    "voucherQueryMessages",
    "headDeductions",
    "ifmsAuditLogs",
    "pfmsData",
    "pfmsSummary",
    "pfmsFinancialDetails"
  ]);

  try {
    await client.connect();
    console.log(`Connected to PMS database '${dbName}' to verify and drop FMS tables...`);

    // Fetch all table names in public schema
    const res = await client.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
    );

    const allTables = res.rows.map(r => r.tablename);
    const existingFmsTables = allTables.filter(t => fmsTablesToDrop.has(t));

    if (existingFmsTables.length === 0) {
      console.log("No FMS-related tables found in PMS database. It is already strictly clean!");
      return;
    }

    console.log("Found FMS tables in PMS database to drop:", existingFmsTables);

    // Drop tables with CASCADE to handle foreign key dependencies
    for (const table of existingFmsTables) {
      try {
        await client.query(`DROP TABLE IF EXISTS "${table}" CASCADE`);
        console.log(`Dropped table: ${table}`);
      } catch (err) {
        console.error(`Failed to drop table ${table}:`, err.message);
      }
    }

    console.log("PMS database cleaned of all FMS-specific tables.");
  } catch (err) {
    console.error("Error cleaning PMS database:", err.message);
  } finally {
    await client.end();
  }
}

purgeFmsTablesFromPms();
