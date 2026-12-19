// 1. Load environment variables FIRST before any other imports
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const admin = require("firebase-admin");

// Config & Clients
const { initDB } = require("./config/db.js");
const redisClient = require("./redis/index.js");
const ytmusic = require("./config/ytmusic.js");

// Routes
const apiRoutes = require("./router/routes.js");

// Initialize Firebase Admin
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const app = express();
app.use(cors());
app.use(express.json());

// Mount all API routes
app.use("/api", apiRoutes);

const startServer = async () => {
  const PORT = process.env.PORT || 5000;

  try {
    // 1. Connect Postgres FIRST (required by both routes and BullMQ worker)
    await initDB();

    // 2. Connect Redis (non-fatal if Redis is temporarily down in local dev)
    try {
      await redisClient.connectClient();
    } catch (redisErr) {
      console.warn("⚠️ Redis connection failed (continuing without L1 cache):", redisErr.message);
    }

    // 3. Start BullMQ worker ONLY after DB is ready
    if (process.env.REDIS_URL) {
      require("./workers/artistSync.worker.js");
      console.log("✅ Artist sync BullMQ worker started");
    } else {
      console.warn("⚠️ REDIS_URL missing in .env — BullMQ worker disabled");
    }

    // 4. Optional: pre-warm YTMusic in background so first request is fast
    ytmusic.getClient().catch(() => {});

    // 5. Start accepting HTTP traffic last
    app.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("❌ Failed to start server:", err);
    process.exit(1);
  }
};

startServer();