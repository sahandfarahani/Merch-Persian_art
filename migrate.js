require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

async function migrate() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false }
  });

  try {
    const sql = fs.readFileSync(path.join(__dirname, "db", "migration.sql"), "utf8");
    await pool.query(sql);
  } finally {
    await pool.end();
  }
}

migrate()
  .then(() => console.log("Database migration completed"))
  .catch((error) => {
    console.error("Database migration failed:", error.message);
    process.exit(1);
  });
