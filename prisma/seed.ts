// Idempotent seed: safe to run on every deploy (`npm run db:seed`), not
// just once. Much smaller than it used to be — there is no permission
// catalog or role table to populate anymore, roles are a fixed enum (see
// docs/adr/0005-fixed-roles.md). This only ensures a default department
// and a first ADMINISTRADOR user exist.
//
// Run standalone with `npm run db:seed`, or automatically via
// `prisma migrate dev` (wired through `prisma.config.ts` → `migrations.seed`).
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/common/utils/password.util.js';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function seedDefaultDepartment(): Promise<{ id: string }> {
  return prisma.department.upsert({
    where: { code: 'DG' },
    update: {},
    create: { name: 'Dirección General', code: 'DG', description: 'Departamento raíz por defecto.' },
  });
}

/**
 * Upsert, not "skip if exists": every row's `role` column defaults to
 * `SOLICITANTE` (see the Prisma schema), so on a first migration an
 * already-existing admin row would otherwise get demoted. Re-asserting
 * `role: 'ADMINISTRADOR'` here every run guarantees the seeded admin never
 * silently loses access.
 */
async function seedAdminUser(departmentId: string): Promise<void> {
  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@montalvo.local';
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    await prisma.user.update({ where: { email }, data: { role: 'ADMINISTRADOR' } });
    console.log(`Admin user "${email}" already exists — confirmed role ADMINISTRADOR.`);
    return;
  }

  const passwordHash = await hashPassword(process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe123!');
  await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName: process.env.SEED_ADMIN_FIRST_NAME ?? 'Admin',
      lastName: process.env.SEED_ADMIN_LAST_NAME ?? 'Montalvo',
      departmentId,
      role: 'ADMINISTRADOR',
    },
  });
  console.log(`Created admin user "${email}" with role ADMINISTRADOR.`);
}

async function main() {
  const department = await seedDefaultDepartment();
  await seedAdminUser(department.id);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
