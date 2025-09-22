const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

(async () => {
  const customers = await prisma.customer.findMany({ orderBy: { id: "asc" } });
  let n = 1;
  for (const c of customers) {
    if (c.slNo == null) {
      await prisma.customer.update({
        where: { id: c.id },
        data: { slNo: n },
      });
      n++;
    }
  }
  console.log("Backfilled slNo.");
  await prisma.$disconnect();
})();
