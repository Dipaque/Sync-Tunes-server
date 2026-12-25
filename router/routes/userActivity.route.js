const express = require("express");

const {
  likeEntity,
  getLikedSongs,
  getLibrary,
} = require("../../controller/userActivity.controller.js");

const {
  getMyRooms,
} = require("../../controller/jam.controller.js");
const { authenticate } = require("../../middlewares/auth.middleware.js");

const router = express.Router();

// Apply middlewares to all routes in this file
router.use(authenticate);

// Library Routes
router.post('/like-entity', likeEntity);
router.post('/songs', getLikedSongs);
router.post('/all', getLibrary);

// Rooms Route
router.post('/my-rooms', getMyRooms);

module.exports = router;

