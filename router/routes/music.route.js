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

// Define Routes
router.get("/search", cacheRoute, searchMusic);
router.get("/artist/:id",cacheRoute, getArtist);
router.get("/artist/:id/songs",cacheRoute, getArtistSongs);
router.get("/artist/:id/albums",cacheRoute, getArtistAlbums);
router.get("/album/:id",cacheRoute, getAlbum);
router.get("/song/:id/up-next", getUpNext);
router.get("/home",cacheRoute, getHome);
router.get("/playlist/:id",cacheRoute, getPlaylist);
router.get("/lyrics/:id",cacheRoute, getLyrics);
router.get("/song/:id",cacheRoute, getSongInfo);

module.exports = router;