// routes/playlistRoutes.js
const express = require("express");
const router = express.Router();

// Middlewares
const { authenticate } = require("../../middlewares/auth.middleware.js");

// Controllers
const {
  createPlaylist,
  addSongToPlaylist,
  getAllPlaylists,
  getSinglePlaylist,
  deletePlaylist,
} = require("../../controller/playlist.controller.js");

// Require auth for all playlist operations
router.use(authenticate);

// Routes (mount under `/library/playlists`)
router.post("/", createPlaylist);
router.get("/", getAllPlaylists);
router.get("/:id", getSinglePlaylist);
router.post("/:id/songs", addSongToPlaylist);
router.delete("/:id", deletePlaylist);

module.exports = router;