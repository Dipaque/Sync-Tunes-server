const { getDB } = require("./config/db.js");
const dotenv =  require("dotenv");

dotenv.config();

const testConnection = async () => {
  try {
    const pool = getDB()

    const result = await pool.query(
      "SELECT NOW() AS current_time"
    );
    console.log("PostgreSQL connected!");
    console.log(result.rows[0]);
  } catch (error) {
    console.error("Database connection failed:", error);
  } finally {
    await pool.end();
  }
};

testConnection();