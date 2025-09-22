const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");

dotenv.config();

const app = express();
app.use(express.json());
// ✅ Fix: Configure CORS to allow multiple origins
const allowedOrigins = [
  process.env.CORS_ORIGIN,
  "http://localhost:5173"
];

app.use(cors({
  origin: allowedOrigins
}));

// global BigInt -> string conversion for all JSON responses
const replaceBigInt = require('./lib/serialize'); // path relative to server.js
app.use((req, res, next) => {
  const originalJson = res.json;
  res.json = function (body) {
    try {
      // Convert BigInt values (recursively) to strings before sending
      const safe = replaceBigInt(body);
      return originalJson.call(this, safe);
    } catch (err) {
      // If serialization fails for any reason, fallback to original with best-effort
      console.error('res.json serialization wrapper error:', err);
      return originalJson.call(this, body);
    }
  };
  next();
});


// Middleware
const authMiddleware = require("./middleware/auth");

// Routes
const authRoutes = require("./routes/auth");
const customerRoutes = require("./routes/customers");
const entriesRoutes = require("./routes/entries");
const paymentsRoutes = require("./routes/payments");
const rateRoutes = require("./routes/rate");

// Health check (public)
app.get("/health", (_req, res) =>
  res.json({ ok: true, time: new Date().toISOString() })
);

// Auth routes (public)
app.use("/auth", authRoutes);

// Protected routes (require login)
app.use("/customers", authMiddleware, customerRoutes);
app.use("/entries", authMiddleware, entriesRoutes);
app.use("/payments", authMiddleware, paymentsRoutes);
app.use("/rate", authMiddleware, rateRoutes);

const port = process.env.PORT;
app.listen(port, () => console.log(`✅ API running at http://localhost:${port}`));
