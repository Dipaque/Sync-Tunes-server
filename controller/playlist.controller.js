// controller/playlist.controller.js
const playlistService = require("../service/playlist.service");

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Extracts authenticated user ID set by `authenticate` middleware (Firebase UID / user ID).
 */
const getUserId = (req) => req.user?.uid || req.user?.id || req.user?.user_id || req?.headers?.user_id;

/**
 * POST /api/library/playlists
 * Creates a playlist, stores the initial song, and uploads optional thumbnail (<= 100 KB).
 */
const createPlaylist = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const { playlistName, name, thumbnail, song } = req.body;

    const playlist = await playlistService.createPlaylist({
      userId,
      playlistName: playlistName || name,
      thumbnail: thumbnail || null,
      song,
    });

    return res.status(201).json({
      message: "Playlist created successfully",
      playlist,
    });
  } catch (err) {
    console.error("[PlaylistController] createPlaylist error:", err);
    return res
      .status(err.statusCode || 500)
      .json({ message: err.message || "Failed to create playlist" });
  }
};

/**
 * POST /api/library/playlists/:id/songs
 * Appends a song to an existing user playlist.
 */
const addSongToPlaylist = async (req, res) => {
  try {
    const userId = getUserId(req);
    const { id: playlistId } = req.params;

    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    if (!UUID_REGEX.test(playlistId)) {
      return res.status(400).json({ message: "Invalid playlist ID" });
    }

    const playlist = await playlistService.addSongToPlaylist({
      userId,
      playlistId,
      song: req.body.song,
    });

    return res.status(200).json({
      message: "Song added to playlist",
      playlist,
    });
  } catch (err) {
    console.error("[PlaylistController] addSongToPlaylist error:", err);
    return res
      .status(err.statusCode || 500)
      .json({ message: err.message || "Failed to add song to playlist" });
  }
};

/**
 * GET /api/library/playlists
 * Lists all active playlists owned by the authenticated user.
 */
const getAllPlaylists = async (req, res) => {
  try {
    const userId = getUserId(req);
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const playlists = await playlistService.getUserPlaylists(userId);
    return res.status(200).json({ playlists });
  } catch (err) {
    console.error("[PlaylistController] getAllPlaylists error:", err);
    return res
      .status(err.statusCode || 500)
      .json({ message: "Failed to fetch playlists" });
  }
};

/**
 * GET /api/library/playlists/:id
 * Fetches a single active playlist with all its songs.
 */
const getSinglePlaylist = async (req, res) => {
  try {
    const userId = getUserId(req);
    const { id: playlistId } = req.params;

    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    if (!UUID_REGEX.test(playlistId)) {
      return res.status(400).json({ message: "Invalid playlist ID" });
    }

    const playlist = await playlistService.getPlaylistById({
      userId,
      playlistId,
    });

    return res.status(200).json({ playlist });
  } catch (err) {
    console.error("[PlaylistController] getSinglePlaylist error:", err);
    return res
      .status(err.statusCode || 500)
      .json({ message: err.message || "Failed to fetch playlist" });
  }
};

/**
 * DELETE /api/library/playlists/:id
 * Soft-deletes a playlist (sets status = FALSE / 0).
 */
const deletePlaylist = async (req, res) => {
  try {
    const userId = getUserId(req);
    const { id: playlistId } = req.params;

    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    if (!UUID_REGEX.test(playlistId)) {
      return res.status(400).json({ message: "Invalid playlist ID" });
    }

    await playlistService.deletePlaylist({ userId, playlistId });

    return res.status(200).json({
      message: "Playlist deleted successfully",
    });
  } catch (err) {
    console.error("[PlaylistController] deletePlaylist error:", err);
    return res
      .status(err.statusCode || 500)
      .json({ message: err.message || "Failed to delete playlist" });
  }
};

/**
 * PATCH /api/library/playlists/:id
 * Renames a playlist and/or updates or removes its custom thumbnail.
 */
const updatePlaylist = async (req, res) => {
    try {
      const userId = getUserId(req);
      const { id: playlistId } = req.params;
  
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      if (!UUID_REGEX.test(playlistId)) {
        return res.status(400).json({ message: "Invalid playlist ID" });
      }
  
      const { playlistName, name, thumbnail, removeThumbnail } = req.body;
  
      const playlist = await playlistService.updatePlaylist({
        userId,
        playlistId,
        playlistName: playlistName || name,
        thumbnail: thumbnail || null,
        removeThumbnail: Boolean(removeThumbnail),
      });
  
      return res.status(200).json({
        message: "Playlist updated successfully",
        playlist,
      });
    } catch (err) {
      console.error("[PlaylistController] updatePlaylist error:", err);
      return res
        .status(err.statusCode || 500)
        .json({ message: err.message || "Failed to update playlist" });
    }
  };

  /**
 * DELETE /api/library/playlists/:id/songs/:songId
 * Removes an individual song from a user-owned playlist.
 */
const removeSongFromPlaylist = async (req, res) => {
    try {
      const userId = getUserId(req);
      const { id: playlistId, songId } = req.params;
  
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      if (!UUID_REGEX.test(playlistId)) {
        return res.status(400).json({ message: "Invalid playlist ID" });
      }
      if (!songId) {
        return res.status(400).json({ message: "Invalid song ID" });
      }
  
      const playlist = await playlistService.removeSongFromPlaylist({
        userId,
        playlistId,
        songId,
      });
  
      return res.status(200).json({
        message: "Song removed from playlist",
        playlist,
      });
    } catch (err) {
      console.error("[PlaylistController] removeSongFromPlaylist error:", err);
      return res
        .status(err.statusCode || 500)
        .json({ message: err.message || "Failed to remove song from playlist" });
    }
  };

module.exports = {
  createPlaylist,
  addSongToPlaylist,
  getAllPlaylists,
  getSinglePlaylist,
  deletePlaylist,
  updatePlaylist,
  removeSongFromPlaylist,
};