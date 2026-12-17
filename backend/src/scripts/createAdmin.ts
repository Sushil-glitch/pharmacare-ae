import 'dotenv/config';
import bcrypt from 'bcrypt';
import { prisma } from '../config/prisma.js';
import { ensureCounter, ensureSettings } from '../utils/defaults.js';
import { today } from '../utils/format.js';

async function main() {
  const email = process.env.ADMIN_EMAIL || 'admin@pharmacare.in';
  const password = process.env.ADMIN_PASSWORD || 'Pharma@123';
  const name = process.env.ADMIN_NAME || 'Administrator';
  const phone = process.env.ADMIN_PHONE || '9845012345';

  await ensureSettings(prisma);
  await ensureCounter(prisma);

  const existing = await prisma.staff.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
  });

  if (existing) {
    console.log(`Admin account already exists: ${existing.email}`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const created = await prisma.staff.create({
    data: {
      name,
      email: email.toLowerCase(),
      phone,
      role: 'admin',
      passwordHash,
      active: true,
      joinedOn: today(),
    },
  });
  console.log(`Created admin account: ${created.email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
