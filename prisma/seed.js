require('dotenv').config({ path: '../.env' });
const bcrypt = require("bcrypt");
const prisma = require("../lib/prisma");

async function main() {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;

  if (!username || !password) {
    throw new Error("❌ ADMIN_USERNAME or ADMIN_PASSWORD missing in .env");
  }

  const hashed = await bcrypt.hash(password, 10);

  const existing = await prisma.admin.findUnique({ where: { username } });
  if (existing) {
    console.log(`⚠️ Admin already exists: ${username}`);
  } else {
    await prisma.admin.create({
      data: { username, password: hashed },
    });
    console.log(`✅ Admin created: ${username}`);
  }
}

main()
  .then(() => {
    console.log("Seed finished");
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
