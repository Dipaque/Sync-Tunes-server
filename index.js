// 1. Load environment variables FIRST
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const admin = require("firebase-admin");

const { initDB } = require("./config/db.js");
const redisClient = require("./redis/index.js");
const ytmusic = require("./config/ytmusic.js");
const {
  startArtistSyncWorker,
  stopArtistSyncWorker,
} = require("./workers/artistSync.worker.js");
const { artistSyncQueue } = require("./queues/artistSync.queue.js");
const apiRoutes = require("./router/routes.js");

// Initialize Firebase Admin
const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const app = express();

app.use(express.json({ limit: "250kb" }));
app.use(cors());
app.use(express.json());

// Mount API routes
app.use("/api", apiRoutes);

let server;

const startServer = async () => {
  const PORT = process.env.PORT || 5000;

  try {
    // 1. Connect Postgres first
    await initDB();

    // 2. Connect Redis (non-fatal if temporarily unavailable)
    try {
      await redisClient.connectClient();
    } catch (redisErr) {
      console.warn("⚠️ Redis L1 cache unavailable:", redisErr.message);
    }

    // 3. Start BullMQ worker in the same main process (no paid Render worker needed)
    if (process.env.REDIS_URL) {
      startArtistSyncWorker();
    } else {
      console.warn("⚠️ REDIS_URL not set — BullMQ worker skipped");
    }

    // 4. Pre-warm YTMusic in background
    ytmusic.getClient().catch(() => {});

    // 5. Start Express server
    server = app.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error("❌ Failed to start server:", err);
    process.exit(1);
  }
};

// Graceful shutdown for Render deploys & free-tier spin-downs
const shutdown = async (signal) => {
  console.log(`\n${signal} received. Shutting down gracefully...`);
  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await stopArtistSyncWorker();
    await artistSyncQueue.close();
  } catch (err) {
    console.error("Error during shutdown:", err);
  } finally {
    process.exit(0);
  }
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

startServer();