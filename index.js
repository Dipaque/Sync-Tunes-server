const express = require("express");
const cors = require("cors");
const admin = require("firebase-admin");

// const { initDB } = require("./config/db.js")

require("dotenv").config(); // config env

// Import files
const redisClient = require('./redis/index.js');
const apiRoutes = require('./router/routes.js');

// 1. Initialize Firebase Admin
const serviceAccount = JSON.parse(
  process.env.FIREBASE_SERVICE_ACCOUNT
);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const app = express();
app.use(cors());
app.use(express.json());

// Mount all API routes to a global prefix like /api
app.use('/api', apiRoutes);

const Router = express.Router();

Router.route("/")

const startServer = async() => {
  const PORT = process.env.PORT || 5000;

  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  });
  // connect redis
redisClient.connectClient();

// connect supabase DB
// await initDB();
}

startServer()


