const express = require("express");

// Import routes
const libraryRoutes = require("./routes/userActivity.route.js");
const musicRoutes = require("./routes/music.route.js");

const router = express.Router()
router.use("/library", libraryRoutes)
router.use("/music", musicRoutes)


module.exports =  router ;
