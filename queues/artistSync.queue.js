// queues/artistSync.queue.js
const { Queue } = require("bullmq");
const IORedis = require("ioredis");

/**
 * Dedicated ioredis connection for BullMQ.
 * `maxRetriesPerRequest: null` is required by BullMQ.
 */
const bullConnection = new IORedis(process.env.REDIS_URL, {
  maxRetriesPerRequest: null,
});

bullConnection.on("error", (err) => {
  console.error("BullMQ Redis Error:", err);
});

const ARTIST_SYNC_QUEUE = "artist-sync";

const artistSyncQueue = new Queue(ARTIST_SYNC_QUEUE, {
  connection: bullConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 2000 },
    removeOnComplete: true, // Frees jobId after completion for future 24h refreshes
    removeOnFail: 50,       // Keep last 50 failed jobs for debugging
  },
});

/**
 * Enqueues a background job to persist or refresh an artist in Supabase.
 * Uses a deterministic jobId (without colons) to deduplicate concurrent jobs.
 *
 * @param {"persist"|"refresh"} type
 * @param {Object} payload
 */
const enqueueArtistSyncJob = async (type, payload) => {
  const { artistId } = payload;
  if (!artistId) return;

  await artistSyncQueue.add(type, payload, {
    jobId: `${type}-${artistId}`,
  });
};

module.exports = {
  ARTIST_SYNC_QUEUE,
  bullConnection,
  artistSyncQueue,
  enqueueArtistSyncJob,
};