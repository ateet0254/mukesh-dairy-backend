function calculateSummary(entries) {
  const summary = {
    MORNING: {
      COW: { liters: 0, amount: 0 },
      BUFFALO: { liters: 0, amount: 0 },
      MIX: { liters: 0, amount: 0 },
      totalLiters: 0,
      totalAmount: 0,
      count: 0, // 🔹 unique customers
    },
    EVENING: {
      COW: { liters: 0, amount: 0 },
      BUFFALO: { liters: 0, amount: 0 },
      MIX: { liters: 0, amount: 0 },
      totalLiters: 0,
      totalAmount: 0,
      count: 0, // 🔹 unique customers
    },
    totalLiters: 0,
    totalAmount: 0,
    totalCount: 0, // 🔹 total unique customers
  };

  const seenMorning = new Set();
  const seenEvening = new Set();

  for (const e of entries) {
    const shift = e.shift?.toUpperCase();   // "MORNING" | "EVENING"
    const type = e.milkType?.toUpperCase(); // "COW" | "BUFFALO" | "MIX"

    if (!summary[shift] || !summary[shift][type]) continue;

    const liters = Number(e.quantityL) || 0;
    const amount = Number(e.amount) || 0;

    summary[shift][type].liters += liters;
    summary[shift][type].amount += amount;

    summary[shift].totalLiters += liters;
    summary[shift].totalAmount += amount;

    summary.totalLiters += liters;
    summary.totalAmount += amount;

    summary[shift].count += 1;
    summary.totalCount += 1;
  }

  return summary;
}

module.exports = calculateSummary;
module.exports.calculateSummary = calculateSummary;
