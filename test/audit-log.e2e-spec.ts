import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { setupApp } from './../src/app.setup.js';
import { PrismaService } from './../src/database/prisma/prisma.service.js';
import { hashPassword } from './../src/common/utils/password.util.js';

/**
 * Exercises the full audit-trail loop end to end: creating and deleting a
 * document as an admin writes rows a non-admin cannot read. Seeds its own
 * isolated department/users directly through `PrismaService` (there's no
 * shared e2e fixture/reset mechanism in this repo yet — see `app.e2e-spec.ts`,
 * the only other e2e spec, which doesn't need one since it hits a public
 * route) rather than depending on `npm run db:seed` having been run, and
 * tears everything down in `afterAll` so repeated runs don't accumulate data.
 */
describe('Audit log (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = randomUUID().slice(0, 8);
  let departmentId: string;
  let adminUserId: string;
  let solicitanteUserId: string;
  let adminToken: string;
  let solicitanteToken: string;
  let documentId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = setupApp(moduleFixture.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);

    const department = await prisma.department.create({
      data: { name: `Auditoría E2E ${suffix}`, code: `AUD-${suffix}` },
    });
    departmentId = department.id;

    const passwordHash = await hashPassword('Test-password-123!');
    const admin = await prisma.user.create({
      data: {
        email: `admin-${suffix}@montalvo.local`,
        passwordHash,
        firstName: 'Admin',
        lastName: 'E2E',
        role: 'ADMINISTRADOR',
        departmentId,
      },
    });
    adminUserId = admin.id;

    const solicitante = await prisma.user.create({
      data: {
        email: `solicitante-${suffix}@montalvo.local`,
        passwordHash,
        firstName: 'Solicitante',
        lastName: 'E2E',
        role: 'SOLICITANTE',
        departmentId,
      },
    });
    solicitanteUserId = solicitante.id;

    adminToken = await login(admin.email);
    solicitanteToken = await login(solicitante.email);
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { actorId: { in: [adminUserId, solicitanteUserId] } } });
    await prisma.document.deleteMany({ where: { departmentId } });
    await prisma.refreshToken.deleteMany({ where: { userId: { in: [adminUserId, solicitanteUserId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [adminUserId, solicitanteUserId] } } });
    await prisma.department.delete({ where: { id: departmentId } });
    await app.close();
  });

  async function login(email: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: 'Test-password-123!' })
      .expect(200);
    return response.body.data.accessToken;
  }

  it('rejects a non-admin reading the audit log', () => {
    return request(app.getHttpServer())
      .get('/api/audit-log')
      .set('Authorization', `Bearer ${solicitanteToken}`)
      .expect(403);
  });

  it('records who logged in', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/audit-log')
      .query({ resourceType: 'auth', actorId: adminUserId })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(response.body.data.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ action: 'auth:login', actorId: adminUserId })]),
    );
  });

  it('records a document create, then a delete, each attributed to the admin who did it', async () => {
    const createResponse = await request(app.getHttpServer())
      .post('/api/documents')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Documento de prueba — auditoría')
      .field('departmentId', departmentId)
      .attach('file', Buffer.from('%PDF-1.4 fake content'), { filename: 'test.pdf', contentType: 'application/pdf' })
      .expect(201);
    documentId = createResponse.body.data.id;

    await request(app.getHttpServer())
      .delete(`/api/documents/${documentId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const auditResponse = await request(app.getHttpServer())
      .get('/api/audit-log')
      .query({ resourceType: 'document', actorId: adminUserId })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const actions = auditResponse.body.data.items
      .filter((entry: { resourceId: string }) => entry.resourceId === documentId)
      .map((entry: { action: string }) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['documents:create', 'documents:delete']));
  });
});
