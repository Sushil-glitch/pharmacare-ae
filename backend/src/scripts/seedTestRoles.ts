import 'dotenv/config';
import bcrypt from 'bcrypt';
import { Role } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { ensureCounter, ensureSettings } from '../utils/defaults.js';
import { today } from '../utils/format.js';

const TEST_ROLES: { name: string; email: string; phone: string; role: Role; password: string }[] = [
  { name: 'Admin User', email: 'admin.pc@gmail.com', phone: '9845000001', role: 'admin', password: 'admin@123' },
  { name: 'Pharmacist User', email: 'pharmacist.pc@gmail.com', phone: '9845000002', role: 'pharmacist', password: 'pharmacist@123' },
  { name: 'Cashier User', email: 'cashier.pc@gmail.com', phone: '9845000003', role: 'cashier', password: 'cashier@123' },
];

async function main() {
  await ensureSettings(prisma);
  await ensureCounter(prisma);

  for (const acc of TEST_ROLES) {
    const passwordHash = await bcrypt.hash(acc.password, 12);
    await prisma.staff.upsert({
      where: { email: acc.email },
      update: {
        name: acc.name,
        role: acc.role,
        passwordHash,
        active: true,
      },
      create: {
        name: acc.name,
        email: acc.email,
        phone: acc.phone,
        role: acc.role,
        passwordHash,
        active: true,
        joinedOn: today(),
      },
    });
    console.log(`Ready: ${acc.role} -> ${acc.email} / ${acc.password}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
