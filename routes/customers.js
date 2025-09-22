// backend/routes/customers.js
const express = require("express");
const { z } = require("zod");
const prisma = require("../lib/prisma");
const replaceBigInt = require("../lib/serialize");

const router = express.Router();

// Create schema: slNo required, name required, phone optional, village optional
const CustomerCreate = z.object({
  slNo: z.coerce.number().int().positive(),
  name: z.string().min(1).transform((s) => s.trim()),
  phone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((v) => v === undefined || v === null || v.length > 0, {
      message: "Phone must be non-empty string or omitted",
    }),
  village: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v === "" ? null : v)),
});
const CustomerUpdate = CustomerCreate.partial();

// helper: normalize incoming data to match DB types (BigInt where needed)
function normalizeCustomerInput(input) {
  const out = {};
  if (input.slNo !== undefined) {
    // convert to BigInt for DB if not null/undefined
    out.slNo = BigInt(Number(input.slNo));
  }
  if (input.name !== undefined) out.name = input.name;
  if (input.phone !== undefined) {
    if (input.phone === null) out.phone = null;
    else {
      // remove non-digits then convert (if empty -> null)
      const digits = String(input.phone).replace(/\D/g, "");
      out.phone = digits === "" ? null : BigInt(digits);
    }
  }
  if (input.village !== undefined) out.village = input.village;
  return out;
}

// parse id param robustly (supports BigInt strings)
function parseIdParam(idParam) {
  try {
    return BigInt(idParam);
  } catch {
    const n = Number(idParam);
    if (!Number.isNaN(n)) return n;
    return idParam;
  }
}

router.get("/", async (_req, res) => {
  try {
    const list = await prisma.customers.findMany({
      orderBy: [{ slNo: "asc" }, { name: "asc" }],
    });
    return res.json(replaceBigInt(list));
  } catch (err) {
    console.error("Failed to list customers:", err);
    return res.status(500).json({ error: "Failed to fetch customers" });
  }
});

router.get("/:id", async (req, res) => {
  const idVal = parseIdParam(req.params.id);
  try {
    const item = await prisma.customers.findUnique({ where: { id: BigInt(idVal) } });
    if (!item) return res.status(404).json({ error: "Not found" });
    return res.json(replaceBigInt(item));
  } catch (err) {
    console.error("Failed to get customer:", err);
    return res.status(500).json({ error: "Failed to fetch customer" });
  }
});

router.post("/", async (req, res) => {
  const parsed = CustomerCreate.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors });

  try {
    const dataForDB = normalizeCustomerInput(parsed.data);
    const created = await prisma.customers.create({ data: dataForDB });
    return res.status(201).json(replaceBigInt(created));
  } catch (e) {
    // Prisma unique constraint error
    if (e?.code === "P2002") {
      const target = e.meta?.target ?? [];
      const msg = target.includes("slNo")
        ? "Serial number already exists"
        : target.includes("phone")
        ? "Phone already exists"
        : "Unique constraint failed";
      return res.status(409).json({ error: msg });
    }
    console.error("Create customer failed:", e);
    return res.status(500).json({ error: "Failed to create customer" });
  }
});

router.put("/:id", async (req, res) => {
  const idVal = parseIdParam(req.params.id);
  const parsed = CustomerUpdate.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.errors });

  try {
    const dataForDB = normalizeCustomerInput(parsed.data);
    const updated = await prisma.customers.update({ where: { id: BigInt(idVal) }, data: dataForDB });
    return res.json(replaceBigInt(updated));
  } catch (e) {
    if (e?.code === "P2025") return res.status(404).json({ error: "Not found" });
    if (e?.code === "P2002") {
      const target = e.meta?.target ?? [];
      const msg = target.includes("slNo")
        ? "Serial number already exists"
        : target.includes("phone")
        ? "Phone already exists"
        : "Unique constraint failed";
      return res.status(409).json({ error: msg });
    }
    console.error("Update customer failed:", e);
    return res.status(500).json({ error: "Failed to update customer" });
  }
});

router.delete("/:id", async (req, res) => {
  const idVal = parseIdParam(req.params.id);
  try {
    await prisma.customers.delete({ where: { id: BigInt(idVal) } });
    return res.json({ ok: true });
  } catch (e) {
    if (e?.code === "P2025") return res.status(404).json({ error: "Not found" });
    console.error("Delete customer failed:", e);
    return res.status(500).json({ error: "Failed to delete customer" });
  }
});

module.exports = router;
