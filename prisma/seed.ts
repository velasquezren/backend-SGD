// Idempotent seed: safe to run on every deploy (`npm run db:seed`), not just
// once. It never invents state — it only ensures the permission catalog,
// the SUPER_ADMIN role, and a first admin user exist. See docs/RBAC.md.
//
// Run standalone with `npm run db:seed`, or automatically via
// `prisma migrate dev` (wired through `prisma.config.ts` → `migrations.seed`).
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { ALL_PERMISSIONS, type PermissionKey } from '../src/common/constants/permissions.js';
import { hashPassword } from '../src/common/utils/password.util.js';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

function splitKey(key: PermissionKey): { resource: string; action: string } {
  const [resource, action] = key.split(':');
  return { resource, action };
}

async function seedPermissionCatalog(): Promise<void> {
  for (const key of ALL_PERMISSIONS) {
    const { resource, action } = splitKey(key);
    await prisma.permission.upsert({
      where: { key },
      update: { resource, action },
      create: { key, resource, action },
    });
  }
  console.log(`Permission catalog in sync: ${ALL_PERMISSIONS.length} permissions.`);
}

async function seedSuperAdminRole(): Promise<{ id: string }> {
  const role = await prisma.role.upsert({
    where: { name: 'SUPER_ADMIN' },
    update: {},
    create: { name: 'SUPER_ADMIN', description: 'Full access to every module.', isSystem: true },
  });

  const permissions = await prisma.permission.findMany({ select: { id: true } });
  await prisma.rolePermission.createMany({
    data: permissions.map((p) => ({ roleId: role.id, permissionId: p.id })),
    skipDuplicates: true,
  });

  console.log(`Role "SUPER_ADMIN" holds all ${permissions.length} permissions.`);
  return role;
}

async function seedDefaultDepartment(): Promise<{ id: string }> {
  return prisma.department.upsert({
    where: { code: 'DG' },
    update: {},
    create: { name: 'Dirección General', code: 'DG', description: 'Departamento raíz por defecto.' },
  });
}

async function seedAdminUser(roleId: string, departmentId: string): Promise<void> {
  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@montalvo.local';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin user "${email}" already exists, skipping.`);
    return;
  }

  const passwordHash = await hashPassword(process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe123!');
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName: process.env.SEED_ADMIN_FIRST_NAME ?? 'Admin',
      lastName: process.env.SEED_ADMIN_LAST_NAME ?? 'Montalvo',
      departmentId,
    },
  });
  await prisma.userRole.create({ data: { userId: user.id, roleId } });
  console.log(`Created admin user "${email}" with role SUPER_ADMIN.`);
}

async function main() {
  await seedPermissionCatalog();
  const role = await seedSuperAdminRole();
  const department = await seedDefaultDepartment();
  await seedAdminUser(role.id, department.id);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
