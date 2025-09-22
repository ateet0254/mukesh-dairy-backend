function normalizeToUTCDateOnly(input) {
  const d = new Date(input);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); 
}

function parseRange(query) {
  let from, to;
  if (query.from) from = normalizeToUTCDateOnly(query.from);
  if (query.to) {
    to = normalizeToUTCDateOnly(query.to);
    // ✅ include the full "to" day up to 23:59:59.999 UTC
    to.setUTCHours(23, 59, 59, 999);
  }
  return { from, to };
}


module.exports = { normalizeToUTCDateOnly, parseRange };
