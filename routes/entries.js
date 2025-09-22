// backend/routes/entries.js
const express = require("express");
const { z } = require("zod");
const prisma = require("../lib/prisma");
const replaceBigInt = require("../lib/serialize");
const calculateSummary = require("../utils/calculateSummary");
const { normalizeToUTCDateOnly, parseRange } = require("../lib/date");
const { getRateFromChart } = require("../lib/rate");

const router = express.Router();

const EntryCreate = z.object({
  customerId: z.coerce.number().int().positive(),
  date: z.string().or(z.date()),
  shift: z.enum(["MORNING", "EVENING"]),
  milkType: z.enum(["COW", "BUFFALO", "MIX"]).default("COW"),
  quantityL: z.coerce.number().positive(),
  fat: z.coerce.number().positive().optional().nullable(),
  snf: z.coerce.number().positive().optional().nullable(),
  rate: z.coerce.number().positive().optional().nullable(),
  note: z.string().optional().nullable(),
});

// helper: parse id param (supports BigInt strings)
function parseIdParam(idParam) {
  if (idParam === undefined || idParam === null) return null;
  try {
    return BigInt(idParam);
  } catch {
    const n = Number(idParam);
    return Number.isFinite(n) ? n : idParam;
  }
}

// CREATE entry
router.post("/", async (req, res) => {
  const parsed = EntryCreate.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(parsed.error);

  const data = parsed.data;
  const date = normalizeToUTCDateOnly(data.date);

  // fetch customer using prisma.customers
  const customer = await prisma.customers.findUnique({
    where: { id: BigInt(data.customerId) },
    select: { id: true, name: true, phone: true },
  });
  if (!customer) return res.status(404).json({ error: "Customer not found" });

  // determine effective rate
  let effectiveRate = null;
  if (data.rate) effectiveRate = data.rate;
  else if (data.fat != null && data.snf != null) {
    effectiveRate = getRateFromChart(data.milkType, data.fat, data.snf);
  }

  if (effectiveRate == null) {
    return res.status(400).json({
      error:
        "Rate not found: provide (FAT & SNF) for chart pricing or enter a rate override",
    });
  }

  const amount = Number((data.quantityL * Number(effectiveRate)).toFixed(2));

  try {
    const created = await prisma.milkentry.create({
      data: {
        customerId: BigInt(data.customerId),
        date,
        shift: data.shift,
        milkType: data.milkType,
        quantityL: data.quantityL,
        fat: data.fat ?? null,
        snf: data.snf ?? null,
        rate: effectiveRate,
        amount,
        note: data.note ?? null,
      },
    });

    return res.status(201).json(replaceBigInt(created));
  } catch (e) {
    if (e?.code === "P2002") {
      return res
        .status(409)
        .json({ error: "Entry already exists for this customer, date and shift" });
    }
    console.error("Create entry failed:", e);
    return res.status(500).json({ error: "Failed to create entry" });
  }
});

// LIST entries (?customerId=&from=&to=&shift=)
// LIST entries (?customerId=&from=&to=&shift=)
router.get("/", async (req, res) => {
  try {
    const { from, to, sort } = parseRange(req.query);
    const customerId = req.query.customerId ? req.query.customerId : undefined;
    const shift =
      req.query.shift && (req.query.shift === "MORNING" || req.query.shift === "EVENING")
        ? req.query.shift
        : undefined;

    const where = {};
    if (customerId) {
      where.customerId = BigInt(Number(customerId));
    }
    if (shift) where.shift = shift;
    if (from || to) {
      where.date = {};
      if (from) where.date.gte = from;
      if (to) where.date.lte = to;
    }

    // Replace the old logic with a single, efficient query
    let orderBy;
    if (sort === 'customer') {
      orderBy = [{ shift: "asc" }, { customer: { slNo: "desc" } }];
    } else {
      // Default sort for AddEntry page
      orderBy = [{ shift: "asc" }, { createdAt: "desc" }];
    }
    const enrichedEntries = await prisma.milkentry.findMany({
      where,
      orderBy,
      // Use 'include' to fetch customer data in one go
      include: {
        customer: {
          select: {
            id: true,
            slNo: true,
            name: true,
            phone: true,
          },
        },
      },
    });
    // ✅ Core Fix: Manually format the date to a YYYY-MM-DD string
    const formattedEntries = enrichedEntries.map(entry => { // ✅ Fix: Use `enrichedEntries`
      const formattedDate = entry.date.toISOString().split('T')[0];
      return { ...entry, date: formattedDate };
    })

    return res.json(replaceBigInt(formattedEntries)); // ✅ Fix: Return the formatted array
  } catch (err) {
    console.error("List entries failed:", err);
    return res.status(500).json({ error: "Failed to list entries" });
  }
});

// ✅ New Route: Get all entries and payments for a specific customer in a date range
router.get("/customer-summary", async (req, res) => {
  try {
    const { from, to } = parseRange(req.query);
    const customerId = req.query.customerId ? BigInt(req.query.customerId) : undefined;

    if (!customerId || !from || !to) {
      return res.status(400).json({ error: "customerId, from, and to dates are required" });
    }

    const entries = await prisma.milkentry.findMany({
      where: {
        customerId,
        date: { gte: from, lte: to },
      },
      orderBy: [{ date: "asc" }, { shift: "asc" }],
      include: {
        customer: true,
      },
    });

    const payments = await prisma.payment.findMany({
      where: {
        customerId,
        date: { gte: from, lte: to },
      },
      orderBy: [{ date: "asc" }],
    });

    // Calculate totals
    const totalMilkAmount = entries.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const totalMilkQuantity = entries.reduce((sum, e) => sum + Number(e.quantityL || 0), 0);
    const totalPaidAmount = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const unpaidAmount = totalMilkAmount - totalPaidAmount;

    const formattedEntries = entries.map(entry => {
    const formattedDate = entry.date.toISOString().split('T')[0];
    return { ...entry, date: formattedDate };
  });

  const formattedPayments = payments.map(payment => {
    const formattedDate = payment.date.toISOString().split('T')[0];
    return { ...payment, date: formattedDate };
  });

  return res.json(replaceBigInt({
    entries: formattedEntries,
    payments: formattedPayments,
    totals: {
      totalMilkAmount: totalMilkAmount.toFixed(2),
      totalMilkQuantity: totalMilkQuantity.toFixed(2),
      totalPaidAmount: totalPaidAmount.toFixed(2),
      unpaidAmount: unpaidAmount.toFixed(2),
    },
  }));
  } catch (err) {
    console.error("Customer summary failed:", err);
    return res.status(500).json({ error: "Failed to fetch customer data" });
  }
});

// Daily summary: /entries/summary/daily?date=YYYY-MM-DD
router.get("/summary/daily", async (req, res) => {
  const { date } = req.query;
  if (!date) return res.status(400).json({ error: "Missing date" });

  const targetDate = normalizeToUTCDateOnly(date);
  const nextDate = new Date(targetDate);
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);

  try {
    const entries = await prisma.milkentry.findMany({
      where: {
        date: {
          gte: targetDate,
          lt: nextDate,
        },
      },
      select: { shift: true, milkType: true, quantityL: true, amount: true },
    });

    const summary = calculateSummary(entries);
    return res.json(replaceBigInt(summary));
  } catch (err) {
    console.error("Daily summary error:", err);
    return res.status(500).json({ error: "Failed to load summary" });
  }
});

// Rate lookup
router.get("/rate", (req, res) => {
  let { milkType, fat, snf } = req.query;
  fat = parseFloat(fat);
  snf = parseFloat(snf);

  if (!milkType || isNaN(fat) || isNaN(snf)) {
    return res.status(400).json({ error: "milkType, fat and snf are required numbers" });
  }

  try {
    const rate = getRateFromChart(milkType, fat, snf);
    if (!rate) return res.status(404).json({ error: `No rate found for FAT=${fat}, SNF=${snf}` });
    return res.json({ rate });
  } catch (e) {
    console.error("Rate lookup failed:", e);
    return res.status(500).json({ error: "Rate lookup failed" });
  }
});

// Update entry (PUT /entries/:id)
router.put("/:id", async (req, res) => {
  const idParam = parseIdParam(req.params.id);
  if (!idParam) return res.status(400).json({ error: "Invalid id" });

  try {
    const parsed = EntryCreate.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json(parsed.error);
    const data = parsed.data;

    let effectiveRate = data.rate;
    if (!effectiveRate && data.fat != null && data.snf != null) {
      effectiveRate = getRateFromChart(data.milkType, data.fat, data.snf);
    }
    if (!effectiveRate) {
      return res.status(400).json({ error: "Missing rate or invalid FAT/SNF" });
    }

    const amount = Number((data.quantityL * Number(effectiveRate)).toFixed(2));

    const updated = await prisma.milkentry.update({
      where: { id: idParam },
      data: {
        customerId: data.customerId !== undefined ? BigInt(data.customerId) : undefined,
        date: data.date ? normalizeToUTCDateOnly(data.date) : undefined,
        shift: data.shift,
        milkType: data.milkType,
        quantityL: data.quantityL,
        fat: data.fat ?? null,
        snf: data.snf ?? null,
        rate: effectiveRate,
        amount,
        note: data.note ?? null,
      },
    });

    // attach customer object as before (lookup single)
    let customer = null;
    try {
      if (updated.customerId != null) {
        const c = await prisma.customers.findUnique({
          where: { id: BigInt(updated.customerId.toString()) },
          select: { id: true, slNo: true, name: true },
        });
        customer = c || null;
      }
    } catch (e) {
      console.warn("Customer lookup after update failed:", e);
    }

    return res.json(replaceBigInt({ ...updated, customer }));
  } catch (err) {
    console.error("Update failed:", err);
    return res.status(500).json({ error: "Failed to update entry" });
  }
});

// DELETE /entries/:id
router.delete("/:id", async (req, res) => {
  const idParam = parseIdParam(req.params.id);
  if (!idParam) return res.status(400).json({ error: "Invalid id" });

  try {
    const deleted = await prisma.milkentry.delete({ where: { id: idParam } });

    // fetch and attach customer info (if present)
    let customer = null;
    try {
      if (deleted.customerId != null) {
        const c = await prisma.customers.findUnique({
          where: { id: BigInt(deleted.customerId.toString()) },
          select: { id: true, slNo: true, name: true },
        });
        customer = c || null;
      }
    } catch (e) {
      console.warn("Customer lookup after delete failed:", e);
    }

    return res.json(replaceBigInt({ success: true, deleted: { ...deleted, customer } }));
  } catch (err) {
    if (err?.code === "P2025") {
      return res.status(404).json({ error: "Entry not found" });
    }
    console.error("Delete failed:", err);
    return res.status(500).json({ error: "Failed to delete entry" });
  }
});

module.exports = router;
