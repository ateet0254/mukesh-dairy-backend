// backend/lib/serialize.js
// Recursively convert BigInt -> string and convert Decimal-like values to string
// so JSON.stringify won't produce ugly internal objects on the client.

function isPlainObject(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

function looksLikeDecimalObject(v) {
  // Prisma/decimal toJSON often produces an object with keys { d, e, s }
  return v && typeof v === 'object' && 'd' in v && 'e' in v && 's' in v;
}

function replaceBigIntAndDecimal(value) {
  // BigInt -> string
  if (typeof value === 'bigint') return value.toString();

  // If value is null/primitive -> return directly
  if (value === null || value === undefined) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;

  // If it's an array -> recurse
  if (Array.isArray(value)) return value.map(replaceBigIntAndDecimal);

  // If it's an object, first attempt to detect Decimal-like instances that have a working toString()
  if (typeof value === 'object') {
    try {
      if (typeof value.toString === 'function' && value.toString !== Object.prototype.toString) {
        // many Decimal instances implement toString() -> numeric string
        const s = value.toString();
        if (typeof s === 'string' && /^-?\d+(\.\d+)?$/.test(s.trim())) {
          return s; // numeric string
        }
      }
    } catch (err) {
      // ignore and continue to recursive handling
    }

    // If the DB object was already converted to plain JSON like {d,e,s}, detect and stringify.
    if (looksLikeDecimalObject(value)) {
      // Try to call toString if present (defensive)
      try {
        if (typeof value.toString === 'function') {
          const s = value.toString();
          if (s && s !== '[object Object]') return s;
        }
      } catch (err) {
        // fallback: stringify the object so client sees something consistent
        return JSON.stringify(value);
      }
    }

    // Normal object -> recurse fields
    const out = {};
    for (const k of Object.keys(value)) {
      out[k] = replaceBigIntAndDecimal(value[k]);
    }
    return out;
  }

  // Fallback
  return value;
}

module.exports = replaceBigIntAndDecimal;
