// services/artist.service.js
const { getDB } = require("../config/db");       // Adjust path to your pg Pool file
const redisClient = require("../redis/index.js");  // Adjust path to your RedisClient
const ytmusic = require("../config/ytmusic");    // Your Proxy singleton
const {
  decodeCursor,
  encodeCursor,
  parseLimit,
  paginateArray,
} = require("../utils/artistPagination");
const { enqueueArtistSyncJob } = require("../queues/artistSync.queue");

const L1_TTL_SECONDS = 120; // 2-minute Redis L1 cache bridges the BullMQ write window
const STALE_AFTER_MS = 24 * 60 * 60 * 1000; // 24 hours

// Strict allowlist for dynamic table/column names
const RESOURCE_CONFIG = {
  songs: {
    table: "artist_songs",
    syncedCol: "songs_synced",
    countCol: "songs_count",
  },
  albums: {
    table: "artist_albums",
    syncedCol: "albums_synced",
    countCol: "albums_count",
  },
};

const isStale = (syncedAt) =>
  !syncedAt || Date.now() - new Date(syncedAt).getTime() > STALE_AFTER_MS;

const getL1 = async (key) => {
  try {
    const client = await redisClient.connectClient();
    const raw = await client.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.warn("[ArtistService] Redis L1 read failed:", err.message);
    return null;
  }
};

const setL1 = async (key, value) => {
  try {
    const client = await redisClient.connectClient();
    await client.set(key, JSON.stringify(value), { EX: L1_TTL_SECONDS });
  } catch (err) {
    console.warn("[ArtistService] Redis L1 write failed:", err.message);
  }
};

const dedupeById = (items = [], getId) => {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const id = getId(item);
    if (id && !seen.has(id)) {
      seen.add(id);
      result.push({ id, data: item });
    }
  }
  return result;
};

/**
 * Keyset-paginated query against `artist_songs` or `artist_albums` via pg Pool.
 */
const queryPagedResourceFromDb = async ({ resource, artistId, cursor, limit, total }) => {
  const db = getDB();
  const { table } = RESOURCE_CONFIG[resource];
  const safeLimit = parseLimit(limit);
  const lastPosition = decodeCursor(cursor);

  const { rows } = await db.query(
    `
      SELECT position, data
      FROM ${table}
      WHERE artist_id = $1 AND position > $2
      ORDER BY position ASC
      LIMIT $3
    `,
    [artistId, lastPosition, safeLimit + 1]
  );

  const hasMore = rows.length > safeLimit;
  const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
  const lastRow = pageRows[pageRows.length - 1];

  return {
    items: pageRows.map((r) => r.data),
    nextCursor: hasMore && lastRow ? encodeCursor(lastRow.position) : null,
    hasMore,
    total: typeof total === "number" ? total : pageRows.length,
  };
};

/**
 * Fetches initial artist payload (metadata + first page of songs & albums).
 * Reads from Postgres on cache hit; falls back to YTMusic + BullMQ sync on miss.
 *
 * @param {string} artistId
 * @param {number|string} [limit=20]
 */
const getArtistOverview = async (artistId, limit = 20) => {
  const db = getDB();
  const safeLimit = parseLimit(limit);

  // 1. Check Postgres cache
  const { rows } = await db.query(
    `
      SELECT metadata, songs_synced, albums_synced, songs_count, albums_count, synced_at
      FROM artists
      WHERE id = $1
      LIMIT 1
    `,
    [artistId]
  );

  const cachedArtist = rows[0];

  if (cachedArtist?.songs_synced && cachedArtist?.albums_synced) {
    const [songs, albums] = await Promise.all([
      queryPagedResourceFromDb({
        resource: "songs",
        artistId,
        cursor: null,
        limit: safeLimit,
        total: cachedArtist.songs_count,
      }),
      queryPagedResourceFromDb({
        resource: "albums",
        artistId,
        cursor: null,
        limit: safeLimit,
        total: cachedArtist.albums_count,
      }),
    ]);

    // Stale-while-revalidate via BullMQ
    if (isStale(cachedArtist.synced_at)) {
      enqueueArtistSyncJob("refresh", { artistId }).catch((err) =>
        console.error("[ArtistService] Failed to enqueue refresh:", err)
      );
    }

    return {
      artist: cachedArtist.metadata,
      songs,
      albums,
    };
  }

  // 2. Cache miss: fetch from YouTube Music
  const [artist, allAlbums, allSongs] = await Promise.all([
    ytmusic.getArtist(artistId),
    ytmusic.getArtistAlbums(artistId),
    ytmusic.getArtistSongs(artistId),
  ]);

  // Write to Redis L1 so immediate page-2 requests don't race the BullMQ worker
  await Promise.all([
    setL1(`artist:songs:${artistId}`, allSongs),
    setL1(`artist:albums:${artistId}`, allAlbums),
  ]);

  // Offload Postgres bulk upsert to BullMQ
  enqueueArtistSyncJob("persist", {
    artistId,
    artist,
    allSongs,
    allAlbums,
  }).catch((err) =>
    console.error("[ArtistService] Failed to enqueue persist job:", err)
  );

  return {
    artist,
    songs: paginateArray(allSongs, { limit: safeLimit }),
    albums: paginateArray(allAlbums, { limit: safeLimit }),
  };
};

/**
 * Fetches a cursor page of artist songs or albums.
 * Order of lookup: Redis L1 -> Postgres -> YTMusic fallback.
 *
 * @param {string} artistId
 * @param {"songs"|"albums"} resource
 * @param {{ cursor?: string, limit?: number|string }} options
 */
const getArtistPaginatedResource = async (artistId, resource, { cursor, limit } = {}) => {
  const config = RESOURCE_CONFIG[resource];
  if (!config) throw new Error(`Invalid resource: ${resource}`);

  const safeLimit = parseLimit(limit);
  const l1Key = `artist:${resource}:${artistId}`;

  // 1. Fast path: Redis L1 cache
  const l1List = await getL1(l1Key);
  if (l1List) {
    return paginateArray(l1List, { cursor, limit: safeLimit });
  }

  // 2. Persistent path: Postgres keyset pagination
  const db = getDB();
  const { rows } = await db.query(
    `SELECT ${config.syncedCol} AS synced, ${config.countCol} AS total FROM artists WHERE id = $1 LIMIT 1`,
    [artistId]
  );

  if (rows[0]?.synced) {
    return queryPagedResourceFromDb({
      resource,
      artistId,
      cursor,
      limit: safeLimit,
      total: rows[0].total,
    });
  }

  // 3. Fallback: direct YTMusic fetch + enqueue full sync
  const allItems =
    resource === "songs"
      ? await ytmusic.getArtistSongs(artistId)
      : await ytmusic.getArtistAlbums(artistId);

  await setL1(l1Key, allItems);

  enqueueArtistSyncJob("refresh", { artistId }).catch((err) =>
    console.error("[ArtistService] Failed to enqueue refresh:", err)
  );

  return paginateArray(allItems, { cursor, limit: safeLimit });
};

/**
 * Persists artist metadata, songs, and albums atomically inside a single Postgres transaction.
 * Executed exclusively by the BullMQ worker.
 */
const persistArtistToSupabase = async ({ artistId, artist, allSongs = [], allAlbums = [] }) => {
  const uniqueSongs = dedupeById(allSongs, (s) => s?.videoId || s?.id);
  const uniqueAlbums = dedupeById(allAlbums, (a) => a?.albumId || a?.browseId);

  const db = getDB();
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    // 1. Upsert parent artist row
    await client.query(
      `
        INSERT INTO artists (id, name, metadata, songs_synced, albums_synced, songs_count, albums_count, synced_at)
        VALUES ($1, $2, $3::jsonb, TRUE, TRUE, $4, $5, NOW())
        ON CONFLICT (id)
        DO UPDATE SET
          name = EXCLUDED.name,
          metadata = EXCLUDED.metadata,
          songs_synced = TRUE,
          albums_synced = TRUE,
          songs_count = EXCLUDED.songs_count,
          albums_count = EXCLUDED.albums_count,
          synced_at = NOW()
      `,
      [
        artistId,
        artist?.name || "Unknown Artist",
        JSON.stringify(artist),
        uniqueSongs.length,
        uniqueAlbums.length,
      ]
    );

    // 2. Replace songs cleanly via single UNNEST bulk upsert + prune
    if (uniqueSongs.length > 0) {
      const songIds = uniqueSongs.map((item) => item.id);
      const songPositions = uniqueSongs.map((_, idx) => idx);
      const songPayloads = uniqueSongs.map((item) => JSON.stringify(item.data));

      await client.query(
        `
          INSERT INTO artist_songs (artist_id, song_id, position, data)
          SELECT $1, song_id, position, data
          FROM UNNEST($2::text[], $3::int[], $4::jsonb[]) AS t(song_id, position, data)
          ON CONFLICT (artist_id, song_id)
          DO UPDATE SET
            position = EXCLUDED.position,
            data = EXCLUDED.data
        `,
        [artistId, songIds, songPositions, songPayloads]
      );
    }

    await client.query(
      `DELETE FROM artist_songs WHERE artist_id = $1 AND position >= $2`,
      [artistId, uniqueSongs.length]
    );

    // 3. Replace albums cleanly via single UNNEST bulk upsert + prune
    if (uniqueAlbums.length > 0) {
      const albumIds = uniqueAlbums.map((item) => item.id);
      const albumPositions = uniqueAlbums.map((_, idx) => idx);
      const albumPayloads = uniqueAlbums.map((item) => JSON.stringify(item.data));

      await client.query(
        `
          INSERT INTO artist_albums (artist_id, album_id, position, data)
          SELECT $1, album_id, position, data
          FROM UNNEST($2::text[], $3::int[], $4::jsonb[]) AS t(album_id, position, data)
          ON CONFLICT (artist_id, album_id)
          DO UPDATE SET
            position = EXCLUDED.position,
            data = EXCLUDED.data
        `,
        [artistId, albumIds, albumPositions, albumPayloads]
      );
    }

    await client.query(
      `DELETE FROM artist_albums WHERE artist_id = $1 AND position >= $2`,
      [artistId, uniqueAlbums.length]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
};

/**
 * Fetches fresh data from YTMusic and persists it to Postgres.
 * Executed by the BullMQ worker for stale-while-revalidate jobs.
 */
const refreshArtistFromYtMusic = async (artistId) => {
  const [artist, allAlbums, allSongs] = await Promise.all([
    ytmusic.getArtist(artistId),
    ytmusic.getArtistAlbums(artistId),
    ytmusic.getArtistSongs(artistId),
  ]);

  await Promise.all([
    setL1(`artist:songs:${artistId}`, allSongs),
    setL1(`artist:albums:${artistId}`, allAlbums),
  ]);

  await persistArtistToSupabase({ artistId, artist, allSongs, allAlbums });
};

module.exports = {
  getArtistOverview,
  getArtistPaginatedResource,
  persistArtistToSupabase,
  refreshArtistFromYtMusic,
};