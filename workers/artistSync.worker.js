// workers/artistSync.worker.js
const { Worker } = require("bullmq");
const { ARTIST_SYNC_QUEUE, bullConnection } = require("../queues/artistSync.queue");
const {
  persistArtistToSupabase,
  refreshArtistFromYtMusic,
} = require("../services/artist.service");

let workerInstance = null;

/**
 * Starts the BullMQ worker inside the main Node.js process.
 * Safe to call once on server boot after initDB().
 */
const startArtistSyncWorker = () => {
  if (workerInstance) return workerInstance;

  workerInstance = new Worker(
    ARTIST_SYNC_QUEUE,
    async (job) => {
      if (job.name === "persist") {
        await persistArtistToSupabase(job.data);
      } else if (job.name === "refresh") {
        await refreshArtistFromYtMusic(job.data.artistId);
      }
    },
    {
      connection: bullConnection,
      concurrency: 2,          // Low concurrency so HTTP routes & pg Pool (max: 10) aren't starved
      drainDelay: 30,          // Wait 30s when queue is empty (saves free-tier Redis command quota)
      stalledInterval: 60000,  // Check stalled jobs every 60s instead of 30s
      lockDuration: 60000,
    }
  );

  workerInstance.on("completed", (job) => {
    console.log(`✅ [ArtistSync] Completed ${job.name} for ${job.data.artistId}`);
  });

  workerInstance.on("failed", (job, err) => {
    console.error(
      `❌ [ArtistSync] Failed ${job?.name} for ${job?.data?.artistId}:`,
      err.message
    );
  });

  workerInstance.on("error", (err) => {
    console.error("❌ [ArtistSync] Worker error:", err.message);
  });

  console.log("✅ Artist sync worker running in main process");
  return workerInstance;
};

/**
 * Gracefully finishes active jobs before Render stops/spins down the instance.
 */
const stopArtistSyncWorker = async () => {
  if (!workerInstance) return;
  await workerInstance.close();
  workerInstance = null;
  console.log("🛑 Artist sync worker closed");
};

module.exports = {
  startArtistSyncWorker,
  stopArtistSyncWorker,
};