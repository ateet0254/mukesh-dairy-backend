// backend/routes/payment.js
const express = require("express");
const { z } = require("zod");
const prisma = require("../lib/prisma");
const replaceBigInt = require("../lib/serialize"); // Assuming you still need this for BigInt
const { normalizeToUTCDateOnly, parseRange } = require("../lib/date");

const router = express.Router();

const PaymentCreate = z.object({
  customerId: z.coerce.number().int().positive(),
  date: z.string().or(z.date()),
  amount: z.coerce.number().positive(),
  mode: z.string().optional().nullable(),
  note: z.string().optional().nullable(),
});

function parseIdParam(idParam) {
  if (idParam === undefined || idParam === null) return null;
  try {
    return BigInt(idParam);
  } catch {
    const n = Number(idParam);
    return Number.isFinite(n) ? n : idParam;
  }
}

// Create payment
router.post("/", async (req, res) => {
  const parsed = PaymentCreate.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(parsed.error);

  const data = parsed.data;
  const date = normalizeToUTCDateOnly(data.date);

  try {
    const created = await prisma.payment.create({
      data: { ...data, date },
    });
    res.status(201).json(created);
  } catch (e) {
    if (e.code === "P2003") return res.status(404).json({ error: "Customer not found" });
    console.error("Failed to create payment:", e);
    res.status(500).json({ error: "Failed to create payment" });
  }
});

// List payments (filters: ?customerId=&from=&to=)
router.get("/", async (req, res) => {
  const { from, to } = parseRange(req.query);
  const customerId = req.query.customerId ? BigInt(Number(req.query.customerId)) : undefined;

  const where = {};
  if (customerId) where.customerId = customerId;
  if (from || to) {
    where.date = {};
    if (from) where.date.gte = from;
    if (to) where.date.lte = to;
  }

  try {
    // ✅ FIX: Use 'include' to fetch payments and customer data in one query
    const paymentsWithCustomer = await prisma.payment.findMany({
      where,
      orderBy: [{ date: "desc" }, { id: "desc" }],
      include: {
        customer: {
          select: { id: true, name: true, slNo: true },
        },
      },
    });

    // ✅ FIX: Format the date to a YYYY-MM-DD string
    const formattedPayments = paymentsWithCustomer.map(p => ({
      ...p,
      date: p.date.toISOString().split('T')[0],
    }));
    
    // ✅ FIX: Use `replaceBigInt` to serialize the final array
    return res.json(replaceBigInt(formattedPayments));

  } catch (err) {
    console.error("Failed to list payments:", err);
    res.status(500).json({ error: "Failed to list payments" });
  }
});

// Update payment by id (partial updates supported)
router.put("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid payment id" });
  }

  const PaymentUpdate = z.object({
    customerId: z.coerce.number().int().positive().optional(),
    date: z.string().or(z.date()).optional(),
    amount: z.coerce.number().positive().optional(),
    mode: z.string().optional().nullable(),
    note: z.string().optional().nullable(),
  });

  const parsed = PaymentUpdate.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request", details: parsed.error.errors });
  }

  const payload = parsed.data;
  const data = {};
  if (payload.customerId !== undefined) data.customerId = payload.customerId;
  if (payload.amount !== undefined) data.amount = payload.amount;
  if (payload.mode !== undefined) data.mode = payload.mode;
  if (payload.note !== undefined) data.note = payload.note;
  if (payload.date !== undefined) data.date = normalizeToUTCDateOnly(payload.date);

  try {
    const updated = await prisma.payment.update({
      where: { id },
      data,
    });
    res.json(updated);
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ error: "Payment not found" });
    }
    console.error("Failed to update payment:", err);
    res.status(500).json({ error: "Failed to update payment" });
  }
});

// Delete payment by id
router.delete("/:id", async (req, res) => {
  const id = parseIdParam(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid payment id" });
  }

  try {
    const deleted = await prisma.payment.delete({
      where: { id },
    });
    return res.json({ success: true, deleted });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ error: "Payment not found" });
    }
    console.error("Failed to delete payment:", err);
    return res.status(500).json({ error: "Failed to delete payment" });
  }
});

module.exports = router;  