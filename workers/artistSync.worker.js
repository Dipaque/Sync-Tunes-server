// workers/artistSync.worker.js
const { Worker } = require("bullmq");
const { ARTIST_SYNC_QUEUE, bullConnection } = require("../queues/artistSync.queue");
const {
  persistArtistToSupabase,
  refreshArtistFromYtMusic,
} = require("../service/artist.service");

const artistSyncWorker = new Worker(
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
    concurrency: 5,
  }
);

artistSyncWorker.on("completed", (job) => {
  console.log(`✅ [ArtistSync] Completed ${job.name} for ${job.data.artistId}`);
});

artistSyncWorker.on("failed", (job, err) => {
  console.error(`❌ [ArtistSync] Failed ${job?.name} for ${job?.data?.artistId}:`, err.message);
});

module.exports = artistSyncWorker;