// routes/musicRoutes.js
const express = require("express");
const router = express.Router();

// Import Middlewares
const { authenticate } = require("../../middlewares/auth.middleware.js");
const { cacheRoute } = require("../../middlewares/cache.middleware.js");

// Import Controllers
const {
  searchMusic,
  getArtist,
  getArtistSongs,
  getArtistAlbums,
  getAlbum,
  getUpNext,
  getHome,
  getPlaylist,
  getLyrics,
  getSongInfo,
} = require("../../controller/music.controller.js");

// Apply middlewares to all routes in this file
router.use(authenticate);
router.use(cacheRoute);

// Define Routes
router.get("/search", searchMusic);
router.get("/artist/:id", getArtist);
router.get("/artist/:id/songs", getArtistSongs);
router.get("/artist/:id/albums", getArtistAlbums);
router.get("/album/:id", getAlbum);
router.get("/song/:id/up-next", getUpNext);
router.get("/home", getHome);
router.get("/playlist/:id", getPlaylist);
router.get("/lyrics/:id", getLyrics);
router.get("/song/:id", getSongInfo);

module.exports = router;