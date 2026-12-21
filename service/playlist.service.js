// services/playlist.service.js
const { getDB } = require("../config/db");
const supabase = require("../config/supabase");

const THUMBNAIL_BUCKET = "playlist_thumbnails";
const MAX_THUMBNAIL_BYTES = 100 * 1024; // 100 KB
const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

const MIME_TO_EXT = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const parseThumbnailDataUrl = (dataUrl) => {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) {
    const err = new Error("Invalid thumbnail format. Expected a Base64 image.");
    err.statusCode = 400;
    throw err;
  }

  const contentType = match[1].toLowerCase();
  const ext = MIME_TO_EXT[contentType];
  if (!ext) {
    const err = new Error("Unsupported image type. Use JPEG, PNG, WebP, or GIF.");
    err.statusCode = 400;
    throw err;
  }

  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length > MAX_THUMBNAIL_BYTES) {
    const err = new Error("Thumbnail exceeds the maximum allowed size of 100 KB.");
    err.statusCode = 400;
    throw err;
  }

  return { buffer, contentType, ext };
};

const sanitizeSong = (song) => {
  if (!song || !song.id) return null;
  return {
    id: String(song.id),
    title: song.title || "Untitled",
    image: song.image || "",
    channelName: song.channelName || "",
    artistId: song.artistId || "",
    playedBy: song.playedBy || "Solo Player",
    addedAt: new Date().toISOString(),
  };
};

/**
 * Uploads thumbnail to the private bucket under `${userId}/${playlistId}.${ext}`.
 * Returns the internal storage path to store in Postgres.
 */
const uploadPlaylistThumbnail = async (userId, playlistId, thumbnailDataUrl) => {
  const { buffer, contentType, ext } = parseThumbnailDataUrl(thumbnailDataUrl);
  const filePath = `${userId}/${playlistId}.${ext}`;

  const { error } = await supabase.storage
    .from(THUMBNAIL_BUCKET)
    .upload(filePath, buffer, {
      contentType,
      upsert: true,
    });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  return filePath;
};

/**
 * Generates a temporary signed URL for a single stored thumbnail path.
 */
const signSingleThumbnail = async (filePath) => {
  if (!filePath) return null;

  const { data, error } = await supabase.storage
    .from(THUMBNAIL_BUCKET)
    .createSignedUrl(filePath, SIGNED_URL_TTL_SECONDS);

  if (error) {
    console.warn(`[PlaylistService] Failed to sign thumbnail ${filePath}:`, error.message);
    return null;
  }

  return data?.signedUrl || null;
};

/**
 * Batch-signs multiple thumbnail paths in a single Supabase Storage request.
 * @param {string[]} paths
 * @returns {Promise>}
 */
const signThumbnailsBatch = async (paths = []) => {
  const urlMap = new Map();
  const validPaths = paths.filter(Boolean);
  if (validPaths.length === 0) return urlMap;

  const { data, error } = await supabase.storage
    .from(THUMBNAIL_BUCKET)
    .createSignedUrls(validPaths, SIGNED_URL_TTL_SECONDS);

  if (error || !Array.isArray(data)) {
    console.warn("[PlaylistService] Batch thumbnail signing failed:", error?.message);
    return urlMap;
  }

  for (const item of data) {
    if (item.path && item.signedUrl) {
      urlMap.set(item.path, item.signedUrl);
    }
  }

  return urlMap;
};

/**
 * 1. Create playlist in DB -> upload thumbnail to private bucket -> save storage path -> return signed URL.
 */
const createPlaylist = async ({ userId, playlistName, song, thumbnail }) => {
  const db = getDB();
  const trimmedName = (playlistName || "").trim();

  if (!trimmedName) {
    const err = new Error("Playlist name is required.");
    err.statusCode = 400;
    throw err;
  }

  // Validate before inserting so bad images don't create orphan rows
  if (thumbnail) {
    parseThumbnailDataUrl(thumbnail);
  }

  const cleanSong = sanitizeSong(song);
  const initialSongs = cleanSong ? [cleanSong] : [];

  // Step 1: Insert playlist first to get playlist.id
  const { rows } = await db.query(
    `
      INSERT INTO playlists (user_id, name, songs, status)
      VALUES ($1, $2, $3::jsonb, TRUE)
      RETURNING id, user_id, name, thumbnail, songs, status, created_at, updated_at
    `,
    [userId, trimmedName, JSON.stringify(initialSongs)]
  );

  let playlist = rows[0];
  let signedThumbnailUrl = null;

  // Step 2: Upload thumbnail to private bucket using playlist.id as reference
  if (thumbnail) {
    try {
      const storagePath = await uploadPlaylistThumbnail(userId, playlist.id, thumbnail);

      const { rows: updatedRows } = await db.query(
        `
          UPDATE playlists
          SET thumbnail = $1, updated_at = NOW()
          WHERE id = $2 AND user_id = $3 AND status = TRUE
          RETURNING id, user_id, name, thumbnail, songs, status, created_at, updated_at
        `,
        [storagePath, playlist.id, userId]
      );

      if (updatedRows[0]) {
        playlist = updatedRows[0];
        signedThumbnailUrl = await signSingleThumbnail(storagePath);
      }
    } catch (storageErr) {
      console.error(
        `[PlaylistService] Thumbnail upload failed for playlist ${playlist.id}:`,
        storageErr.message
      );
    }
  }

  return {
    ...playlist,
    thumbnail: signedThumbnailUrl,
  };
};

/**
 * 2. Add song to an existing active playlist.
 */
const addSongToPlaylist = async ({ userId, playlistId, song }) => {
  const db = getDB();
  const cleanSong = sanitizeSong(song);

  if (!cleanSong) {
    const err = new Error("Valid song details with an id are required.");
    err.statusCode = 400;
    throw err;
  }

  const { rows } = await db.query(
    `
      SELECT id, songs
      FROM playlists
      WHERE id = $1 AND user_id = $2 AND status = TRUE
      LIMIT 1
    `,
    [playlistId, userId]
  );

  if (!rows[0]) {
    const err = new Error("Playlist not found.");
    err.statusCode = 404;
    throw err;
  }

  const existingSongs = Array.isArray(rows[0].songs) ? rows[0].songs : [];
  if (existingSongs.some((s) => s.id === cleanSong.id)) {
    const err = new Error("Song is already in this playlist.");
    err.statusCode = 409;
    throw err;
  }

  const { rows: updatedRows } = await db.query(
    `
      UPDATE playlists
      SET songs = songs || $1::jsonb, updated_at = NOW()
      WHERE id = $2 AND user_id = $3 AND status = TRUE
      RETURNING id, user_id, name, thumbnail, songs, status, created_at, updated_at
    `,
    [JSON.stringify([cleanSong]), playlistId, userId]
  );

  const updated = updatedRows[0];
  return {
    ...updated,
    thumbnail: await signSingleThumbnail(updated.thumbnail),
  };
};

/**
 * 3. List all active playlists for the user with batch-signed thumbnail URLs.
 */
const getUserPlaylists = async (userId) => {
  const db = getDB();

  const { rows } = await db.query(
    `
      SELECT
        id,
        user_id,
        name,
        thumbnail,
        songs,
        jsonb_array_length(songs) AS song_count,
        created_at,
        updated_at
      FROM playlists
      WHERE user_id = $1 AND status = TRUE
      ORDER BY created_at DESC
    `,
    [userId]
  );

  // Batch-sign all custom thumbnails in one call
  const signedMap = await signThumbnailsBatch(rows.map((r) => r.thumbnail));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    thumbnail: row.thumbnail ? signedMap.get(row.thumbnail) || null : null,
    songCount: Number(row.song_count) || 0,
    songs: Array.isArray(row.songs) ? row.songs.slice(0, 4) : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
};

/**
 * 4. Fetch a single active playlist with a fresh signed thumbnail URL.
 */
const getPlaylistById = async ({ userId, playlistId }) => {
  const db = getDB();

  const { rows } = await db.query(
    `
      SELECT id, user_id, name, thumbnail, songs, created_at, updated_at
      FROM playlists
      WHERE id = $1 AND user_id = $2 AND status = TRUE
      LIMIT 1
    `,
    [playlistId, userId]
  );

  if (!rows[0]) {
    const err = new Error("Playlist not found.");
    err.statusCode = 404;
    throw err;
  }

  return {
    ...rows[0],
    thumbnail: await signSingleThumbnail(rows[0].thumbnail),
  };
};

/**
 * 5. Soft-delete playlist by setting status = FALSE (0).
 *    Thumbnail remains intact in the private bucket for recovery/audit.
 */
const deletePlaylist = async ({ userId, playlistId }) => {
  const db = getDB();

  const { rows } = await db.query(
    `
      UPDATE playlists
      SET status = FALSE, updated_at = NOW()
      WHERE id = $1 AND user_id = $2 AND status = TRUE
      RETURNING id, status
    `,
    [playlistId, userId]
  );

  if (!rows[0]) {
    const err = new Error("Playlist not found or already deleted.");
    err.statusCode = 404;
    throw err;
  }

  return rows[0];
};

/**
 * 6. Updates a playlist's name and/or custom thumbnail.
 */
const updatePlaylist = async ({
  userId,
  playlistId,
  playlistName,
  thumbnail,
  removeThumbnail = false,
}) => {
  const db = getDB();

  // Verify playlist exists and belongs to the user
  const { rows: existingRows } = await db.query(
    `
      SELECT id, name, thumbnail, songs
      FROM playlists
      WHERE id = $1 AND user_id = $2 AND status = TRUE
      LIMIT 1
    `,
    [playlistId, userId]
  );

  const existing = existingRows[0];
  if (!existing) {
    const err = new Error("Playlist not found.");
    err.statusCode = 404;
    throw err;
  }

  const nextName =
    typeof playlistName === "string" && playlistName.trim()
      ? playlistName.trim()
      : existing.name;

  // Validate new thumbnail upfront before touching storage/DB
  if (thumbnail) {
    parseThumbnailDataUrl(thumbnail);
  }

  let nextStoragePath = existing.thumbnail;

  if (thumbnail) {
    const uploadedPath = await uploadPlaylistThumbnail(
      userId,
      playlistId,
      thumbnail
    );

    // Clean up previous file if extension changed (e.g. .png -> .jpg)
    if (existing.thumbnail && existing.thumbnail !== uploadedPath) {
      supabase.storage
        .from(THUMBNAIL_BUCKET)
        .remove([existing.thumbnail])
        .catch(() => {});
    }

    nextStoragePath = uploadedPath;
  } else if (removeThumbnail) {
    if (existing.thumbnail) {
      supabase.storage
        .from(THUMBNAIL_BUCKET)
        .remove([existing.thumbnail])
        .catch(() => {});
    }
    nextStoragePath = null;
  }

  const { rows: updatedRows } = await db.query(
    `
      UPDATE playlists
      SET name = $1, thumbnail = $2, updated_at = NOW()
      WHERE id = $3 AND user_id = $4 AND status = TRUE
      RETURNING id, user_id, name, thumbnail, songs, status, created_at, updated_at
    `,
    [nextName, nextStoragePath, playlistId, userId]
  );

  const updated = updatedRows[0];
  return {
    ...updated,
    thumbnail: await signSingleThumbnail(updated.thumbnail),
  };
};

/**
 * 7. Removes a single song from an active user playlist by song ID.
 */
const removeSongFromPlaylist = async ({ userId, playlistId, songId }) => {
  const db = getDB();

  if (!songId) {
    const err = new Error("Song ID is required.");
    err.statusCode = 400;
    throw err;
  }

  const { rows } = await db.query(
    `
      UPDATE playlists
      SET
        songs = COALESCE(
          (
            SELECT jsonb_agg(elem ORDER BY ord)
            FROM jsonb_array_elements(songs) WITH ORDINALITY AS t(elem, ord)
            WHERE elem->>'id' <> $1
          ),
          '[]'::jsonb
        ),
        updated_at = NOW()
      WHERE
        id = $2
        AND user_id = $3
        AND status = TRUE
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(songs) AS e
          WHERE e->>'id' = $1
        )
      RETURNING id, user_id, name, thumbnail, songs, status, created_at, updated_at
    `,
    [String(songId), playlistId, userId]
  );

  if (!rows[0]) {
    const err = new Error("Playlist or song not found.");
    err.statusCode = 404;
    throw err;
  }

  const updated = rows[0];
  return {
    ...updated,
    thumbnail: await signSingleThumbnail(updated.thumbnail),
  };
};

module.exports = {
  createPlaylist,
  addSongToPlaylist,
  getUserPlaylists,
  getPlaylistById,
  deletePlaylist,
  updatePlaylist,
  removeSongFromPlaylist,
};