// backend/lib/prisma.js
const { PrismaClient } = require('@prisma/client');

let prisma;
if (!global.__prisma) {
  global.__prisma = new PrismaClient();
}
prisma = global.__prisma;


// --- Aliases to keep old route names working ---
try {
  if (!prisma.customer && prisma.customers) prisma.customer = prisma.customers;
  if (!prisma.MilkEntry && prisma.milkentry) prisma.MilkEntry = prisma.milkentry;
  if (!prisma.milkEntry && prisma.milkentry) prisma.milkEntry = prisma.milkentry;
  // payment and admin use same names (prisma.payment, prisma.admin)
} catch (e) {
  console.warn('Prisma alias setup warning:', e);
}

// --- Auto-recover / log for connection pool errors ---
// If Prisma reports a fatal pool error, disconnect so a process manager can restart.
// This avoids the app being stuck with exhausted connections.
prisma.$on && prisma.$on('error', (e) => {
  try {
    const msg = String(e?.message || e);
    console.error('Prisma runtime error event:', msg);

    if (
      msg.includes('Timed out fetching a new connection') ||
      msg.includes('Timed out acquiring a connection') ||
      msg.includes("Can't reach database server") ||
      msg.includes('connection pool')
    ) {
      console.error('Prisma detected connection-pool issue — disconnecting client to allow recovery.');
      prisma
        .$disconnect()
        .catch(() => {})
        .finally(() => {
          // If you run under a process manager, letting the process exit is often best:
          // process.exit(1);
        });
    }
  } catch (inner) {
    console.error('Error handling Prisma error event:', inner);
  }
});

// --- Robust inspector for model metadata (works across Prisma versions) ---
prisma.inspectModel = (modelName) => {
  try {
    // Try several places where Prisma runtime may store model metadata
    const tryFromDmmf = (dmmf) => {
      if (!dmmf) return null;
      const map = dmmf.modelMap || (dmmf.datamodel && dmmf.datamodel.models);
      if (!map) return null;
      const key = Object.keys(map).find(k => k.toLowerCase() === String(modelName).toLowerCase());
      const model = key ? map[key] : map[modelName];
      if (!model) return null;
      // fields format may vary by runtime; be defensive
      const fields = model.fields || model.model?.fields || [];
      return fields.map(f => ({
        name: f.name || f.fieldName || f.columnName,
        kind: f.kind || (f.relation ? 'object' : 'scalar'),
        type: f.type || (f.relation && 'relation') || null,
        isList: !!f.isList,
        isRequired: !!f.isRequired,
        relationName: f.relationName || f.relation?.name || null,
      }));
    };

    // 1) _dmmf (most common)
    if (prisma._dmmf) {
      const r = tryFromDmmf(prisma._dmmf);
      if (r) return r;
    }

    // 2) _originalClient._dmmf (some prisma builds)
    if (prisma._originalClient && prisma._originalClient._dmmf) {
      const r = tryFromDmmf(prisma._originalClient._dmmf);
      if (r) return r;
    }

    // 3) _runtimeDataModel (alternative runtime)
    if (prisma._runtimeDataModel && prisma._runtimeDataModel.models) {
      const models = prisma._runtimeDataModel.models;
      const key = Object.keys(models).find(k => k.toLowerCase() === String(modelName).toLowerCase());
      const m = key ? models[key] : models[modelName];
      if (m) {
        const fields = m.fields || [];
        return fields.map(f => ({
          name: f.name || f.fieldName || f.columnName,
          kind: f.kind || (f.relation ? 'object' : 'scalar'),
          type: f.type || null,
          isList: !!f.isList,
          isRequired: !!f.isRequired,
          relationName: f.relationName || null,
        }));
      }
    }

    // 4) best-effort: list top-level keys that look like models (fallback)
    const candidates = Object.keys(prisma).filter(k => !k.startsWith('_') && typeof prisma[k] === 'object');
    if (candidates.includes(modelName)) {
      // return a basic stub (no field detail)
      return [{ name: '(model available)', kind: 'object', type: null }];
    }

    return null;
  } catch (e) {
    console.warn('inspectModel failed:', e);
    return null;
  }
};

module.exports = prisma;
