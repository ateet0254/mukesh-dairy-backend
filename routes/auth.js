const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const prisma = require("../lib/prisma");

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "supersecret"; // keep in .env

// Login route
router.post("/login", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: "Missing credentials" });
  }

  const admin = await prisma.admin.findUnique({ where: { username } });
  if (!admin) {
    return res.status(401).json({ error: "Invalid username or password" });
  }

  const valid = await bcrypt.compare(password, admin.password);
  if (!valid) {
    return res.status(401).json({ error: "Invalid username or password" });
  }

  // 👇 Convert BigInt id to string before signing
  const safePayload = {
    id: typeof admin.id === "bigint" ? admin.id.toString() : admin.id,
    username: admin.username,
  };

  const token = jwt.sign(safePayload, JWT_SECRET, { expiresIn: "5h" });

  res.json({
    token,
    user: safePayload, // optional: return user info with token
  });
});

module.exports = router;
