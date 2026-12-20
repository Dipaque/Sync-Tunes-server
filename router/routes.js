const express = require("express");

// Import routes
const libraryRoutes = require("./routes/userActivity.route.js");
const musicRoutes = require("./routes/music.route.js");

const playlistRoutes = require("./routes/playlist.route.js");

const router = express.Router()
router.use("/library", libraryRoutes)
router.use("/library/playlists", playlistRoutes);
router.use("/music", musicRoutes)


module.exports =  router ;
