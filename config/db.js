const pg = require("pg");
const dotenv = require("dotenv");

dotenv.config();

const { Pool } = pg;

let pool;

const initDB = async () => {
    if (pool) return pool;
  
    pool = new Pool({
      connectionString: process.env.SUPABASE_DB_URL,
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
  
    try {
      await pool.query("SELECT 1");
      console.log("PostgreSQL connected successfully!");
  
      return pool;
    } catch (error) {
      await pool.end();
      pool = null;
      throw error;
    }
  };
  
  const getDB = () => {
    if (!pool) {
      throw new Error("Database not initialized. Call initDB() first.");
    }
  
    return pool;
  };
  
  module.exports = { initDB, getDB };
