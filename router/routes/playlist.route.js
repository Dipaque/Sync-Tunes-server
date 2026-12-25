// routes/playlistRoutes.js
const express = require("express");
const router = express.Router();

// Middlewares
const { authenticate } = require("../../middlewares/auth.middleware.js");
const { cacheRoute } = require("../../middlewares/cache.middleware.js");

// Controllers
const {
  createPlaylist,
  addSongToPlaylist,
  getAllPlaylists,
  getSinglePlaylist,
  deletePlaylist,
  updatePlaylist,
  removeSongFromPlaylist,
} = require("../../controller/playlist.controller.js");

// Require auth for all playlist operations
router.use(authenticate);
router.use(cacheRoute);

// Routes (mount under `/library/playlists`)
router.post("/", createPlaylist);
router.get("/", getAllPlaylists);
router.get("/:id", getSinglePlaylist);
router.post("/:id/songs", addSongToPlaylist);
router.delete("/:id", deletePlaylist);
router.patch("/:id", updatePlaylist);
router.delete("/:id/songs/:songId", removeSongFromPlaylist);

module.exports = router;