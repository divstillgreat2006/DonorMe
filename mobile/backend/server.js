const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGODB_URI || process.env.MONGO_URI;

// Middleware
app.use(cors());
app.use(express.json());

// Helper para ligtas na i-mount ang mga route files habang binubuo pa
function mountRoute(routePath, candidatePaths) {
  const paths = Array.isArray(candidatePaths) ? candidatePaths : [candidatePaths];

  for (const modulePath of paths) {
    try {
      const router = require(modulePath);
      app.use(routePath, router);
      return;
    } catch (err) {
      if (err.code === "MODULE_NOT_FOUND") {
        // Check if it was the route file itself or a nested dependency
        const missingTarget = err.message || "";
        const isCurrentCandidateMissing =
          missingTarget.includes(modulePath.replace("./", "")) ||
          missingTarget.includes(modulePath.split("/").pop());
        if (!isCurrentCandidateMissing) {
          throw err;
        }
      } else {
        throw err;
      }
    }
  }

  console.warn(`[Route skipped] ${paths.join(" or ")} not found yet (${routePath})`);
}

// API v1 Routes (base sa Section 3.2 API Endpoints Matrix)
mountRoute("/api/v1/auth", "./routes/authRoutes");
mountRoute("/api/v1/users", "./routes/userRoutes");
mountRoute("/api/v1/requests", "./routes/requestRoutes");
mountRoute("/api/v1/appointments", ["./routes/appointmentRoutes", "./routes/appointmentsRoutes"]);
mountRoute("/api/v1/notifications", ["./routes/notificationRoutes", "./routes/notificationsRoutes"]);
mountRoute("/api/v1/admin", "./routes/adminRoutes");
mountRoute("/api/v1/messages", "./routes/messageRoutes");

// Health check
app.get("/api/v1/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    message: "DonorMe backend is running!",
    database:
      mongoose.connection.readyState === 1 ? "Connected" : "Disconnected",
  });
});

// 404 handler para sa hindi kilalang routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.originalUrl} not found`,
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error("Unhandled server error:", err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal server error",
  });
});

// Connect to MongoDB and start server
async function startServer() {
  if (!MONGO_URI) {
    console.error(
      "Missing MongoDB connection string. Set MONGODB_URI or MONGO_URI in .env"
    );
    process.exit(1);
  }

  try {
    await mongoose.connect(MONGO_URI);
    console.log("MongoDB connected successfully!");

    app.listen(PORT, () => {
      console.log(`DonorMe server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
}

startServer();