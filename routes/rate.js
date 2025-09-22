const express = require("express");
const router = express.Router();
const { getRateFromChart } = require("../lib/rate");

// GET /rate?milkType=BUFFALO&fat=5.5&snf=8.6
router.get("/", (req, res) => {
  const { milkType, fat, snf } = req.query;

  if (!milkType || !fat || !snf) {
    return res.status(400).json({ error: "milkType, fat and snf are required" });
  }

  const rate = getRateFromChart(milkType, parseFloat(fat), parseFloat(snf));
  if (!rate) {
    return res.status(404).json({ error: "Rate not found for given values" });
  }

  res.json({ rate });
});

module.exports = router;
