const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const dotenv = require("dotenv");

const serviceRoutes = require("./routes/services");
const errorHandler = require("./middleware/errorHandler");
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || "0.0.0.0";

if (process.env.NODE_ENV === "production" && !process.env.ADMIN_TOKEN) {
  throw new Error("ADMIN_TOKEN must be configured in production");
}

const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, Boolean(origin));
    return callback(null, false);
  },
  methods: ["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "10kb" }));

const counters = { requests: 0, errors: 0 };
app.use((req, res, next) => {
  counters.requests++;
  res.on("finish", () => {
    if (res.statusCode >= 500) counters.errors++;
  });
  next();
});

app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    status: "healthy",
    service: "service-status-dashboard-api",
    timestamp: new Date().toISOString()
  });
});

app.get("/ready", (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ success: ready, status: ready ? "ready" : "not_ready" });
});

app.get("/metrics", (req, res) => {
  res.type("text/plain; version=0.0.4; charset=utf-8").send([
    "# HELP ssd_requests_total Total API process requests",
    "# TYPE ssd_requests_total counter",
    `ssd_requests_total ${counters.requests}`,
    "# HELP ssd_server_errors_total Total HTTP 5xx responses",
    "# TYPE ssd_server_errors_total counter",
    `ssd_server_errors_total ${counters.errors}`,
    "# HELP ssd_process_uptime_seconds Process uptime in seconds",
    "# TYPE ssd_process_uptime_seconds gauge",
    `ssd_process_uptime_seconds ${Math.floor(process.uptime())}`,
    "# HELP ssd_mongodb_connected MongoDB connection availability",
    "# TYPE ssd_mongodb_connected gauge",
    `ssd_mongodb_connected ${mongoose.connection.readyState === 1 ? 1 : 0}`,
    ""
  ].join("\n"));
});

app.get("/api", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Service Status Dashboard API",
    endpoints: {
      health: "GET /health",
      services: "GET /api/services",
      createService: "POST /api/services",
      getService: "GET /api/services/:id",
      updateService: "PUT /api/services/:id",
      deleteService: "DELETE /api/services/:id"
    }
  });
});

app.use("/api/services", serviceRoutes);
app.use((req, res) => res.status(404).json({ success: false, message: "Route not found" }));
app.use(errorHandler);

async function startServer() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not configured");
  try {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
    console.log("Connected to MongoDB Atlas");
    app.listen(PORT, HOST, () => console.log(`Server running on http://${HOST}:${PORT}`));
  } catch (error) {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  }
}

if (require.main === module) startServer();
module.exports = app;
