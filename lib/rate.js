const { getMilkRate } = require("./rateChart");

function getRateFromChart(milkType, fat, snf) {
  if (!milkType || fat == null || snf == null) return null;

  try {
    return getMilkRate(fat, snf);  // same for cow & buffalo
  } catch (e) {
    console.error(`Rate lookup failed for ${milkType}:`, e.message);
    return null;
  }
}

module.exports = { getRateFromChart };
