import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { setupApp } from './../src/app.setup.js';
import { PrismaService } from './../src/database/prisma/prisma.service.js';
import { hashPassword } from './../src/common/utils/password.util.js';

/**
 * Proves department-scoped visibility end to end (see
 * docs/adr/0006-department-scoped-visibility.md) — that a document/folder
 * really is invisible across departments by default, that sharing (at
 * both the document and folder level, the latter cascading to its
 * contents) makes it visible, that a share never grants write access, and
 * that unsharing revokes visibility again. Same self-seeding pattern as
 * `audit-log.e2e-spec.ts` — see its doc-comment for why.
 */
describe('Department-scoped sharing (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const suffix = randomUUID().slice(0, 8);
  let deptAId: string;
  let deptBId: string;
  let userAId: string;
  let userBId: string;
  let adminId: string;
  let tokenA: string;
  let tokenB: string;
  let tokenAdmin: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = setupApp(moduleFixture.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);

    const deptA = await prisma.department.create({ data: { name: `Radiología ${suffix}`, code: `RAD-${suffix}` } });
    const deptB = await prisma.department.create({ data: { name: `Admisión ${suffix}`, code: `ADM-${suffix}` } });
    deptAId = deptA.id;
    deptBId = deptB.id;

    const passwordHash = await hashPassword('Test-password-123!');
    const userA = await prisma.user.create({
      data: { email: `a-${suffix}@montalvo.local`, passwordHash, firstName: 'A', lastName: 'E2E', role: 'SOLICITANTE', departmentId: deptAId },
    });
    const userB = await prisma.user.create({
      data: { email: `b-${suffix}@montalvo.local`, passwordHash, firstName: 'B', lastName: 'E2E', role: 'SOLICITANTE', departmentId: deptBId },
    });
    userAId = userA.id;
    userBId = userB.id;
    // Folder sharing needs `folders:update`, admin-only per docs/RBAC.md
    // (unchanged by this feature — SOLICITANTE could already create a
    // folder but never edit its own creation, the same restriction this
    // test now also exercises for sharing).
    const admin = await prisma.user.create({
      data: { email: `admin-${suffix}@montalvo.local`, passwordHash, firstName: 'Admin', lastName: 'E2E', role: 'ADMINISTRADOR', departmentId: deptAId },
    });
    adminId = admin.id;

    tokenA = await login(userA.email);
    tokenB = await login(userB.email);
    tokenAdmin = await login(admin.email);
  });

  afterAll(async () => {
    await prisma.documentShare.deleteMany({ where: { department: { code: { in: [`RAD-${suffix}`, `ADM-${suffix}`] } } } });
    await prisma.folderShare.deleteMany({ where: { department: { code: { in: [`RAD-${suffix}`, `ADM-${suffix}`] } } } });
    await prisma.document.deleteMany({ where: { departmentId: { in: [deptAId, deptBId] } } });
    await prisma.folder.deleteMany({ where: { departmentId: { in: [deptAId, deptBId] } } });
    await prisma.refreshToken.deleteMany({ where: { userId: { in: [userAId, userBId, adminId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userAId, userBId, adminId] } } });
    await prisma.department.deleteMany({ where: { id: { in: [deptAId, deptBId] } } });
    await app.close();
  });

  async function login(email: string): Promise<string> {
    const response = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: 'Test-password-123!' }).expect(200);
    return response.body.data.accessToken;
  }

  async function uploadDocument(token: string, departmentId: string, folderId?: string): Promise<string> {
    const req = request(app.getHttpServer())
      .post('/api/documents')
      .set('Authorization', `Bearer ${token}`)
      .field('title', `Doc ${randomUUID().slice(0, 8)}`)
      .field('departmentId', departmentId)
      .attach('file', Buffer.from('%PDF-1.4 fake content'), { filename: 'test.pdf', contentType: 'application/pdf' });
    if (folderId) req.field('folderId', folderId);
    const response = await req.expect(201);
    return response.body.data.id;
  }

  describe('documents', () => {
    it('is invisible across departments by default, visible after sharing, and invisible again after unsharing', async () => {
      const documentId = await uploadDocument(tokenA, deptAId);

      await request(app.getHttpServer()).get(`/api/documents/${documentId}`).set('Authorization', `Bearer ${tokenB}`).expect(404);

      const shareResponse = await request(app.getHttpServer())
        .post(`/api/documents/${documentId}/shares`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ departmentId: deptBId })
        .expect(201);
      const shareId = shareResponse.body.data.id;

      await request(app.getHttpServer()).get(`/api/documents/${documentId}`).set('Authorization', `Bearer ${tokenB}`).expect(200);
      await request(app.getHttpServer()).get(`/api/documents/${documentId}/download`).set('Authorization', `Bearer ${tokenB}`).expect(200);

      await request(app.getHttpServer())
        .delete(`/api/documents/${documentId}/shares/${shareId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      await request(app.getHttpServer()).get(`/api/documents/${documentId}`).set('Authorization', `Bearer ${tokenB}`).expect(404);
    });

    it('never grants write access — a shared document still 404s on update/delete for the recipient', async () => {
      const documentId = await uploadDocument(tokenA, deptAId);
      await request(app.getHttpServer())
        .post(`/api/documents/${documentId}/shares`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ departmentId: deptBId })
        .expect(201);

      // `documents:update` is granted to every role (see docs/RBAC.md), so
      // this genuinely exercises the new ownership check rather than
      // being blocked earlier by the permission guard — unlike delete,
      // which is admin-only regardless of sharing and so proves nothing
      // about sharing specifically (an admin is always an owner, see
      // `SharingService.isOwner`).
      await request(app.getHttpServer())
        .patch(`/api/documents/${documentId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ title: 'Hijacked' })
        .expect(404);
    });

    it('rejects a non-owner trying to manage sharing on a document they can read via a share', async () => {
      const documentId = await uploadDocument(tokenA, deptAId);
      await request(app.getHttpServer())
        .post(`/api/documents/${documentId}/shares`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ userId: userBId })
        .expect(201);

      // userB can now read it, but can't re-share it further.
      await request(app.getHttpServer())
        .post(`/api/documents/${documentId}/shares`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ departmentId: deptAId })
        .expect(404);
    });
  });

  describe('folders', () => {
    it('sharing a folder cascades to the documents inside it', async () => {
      // Folder create + share both need `folders:update`/`folders:create`
      // — admin-only for update/share per docs/RBAC.md, unrelated to this
      // feature — hence the admin actor here, not userA.
      const folderResponse = await request(app.getHttpServer())
        .post('/api/folders')
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ name: `Carpeta ${suffix}`, departmentId: deptAId })
        .expect(201);
      const folderId = folderResponse.body.data.id;
      // userA (SOLICITANTE, same owning department as the folder) can
      // still upload into it — folder *editing*/sharing is admin-only,
      // uploading into an owned folder isn't.
      const documentId = await uploadDocument(tokenA, deptAId, folderId);

      await request(app.getHttpServer()).get(`/api/folders/${folderId}`).set('Authorization', `Bearer ${tokenB}`).expect(404);
      await request(app.getHttpServer()).get(`/api/documents/${documentId}`).set('Authorization', `Bearer ${tokenB}`).expect(404);

      await request(app.getHttpServer())
        .post(`/api/folders/${folderId}/shares`)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .send({ departmentId: deptBId })
        .expect(201);

      await request(app.getHttpServer()).get(`/api/folders/${folderId}`).set('Authorization', `Bearer ${tokenB}`).expect(200);
      await request(app.getHttpServer()).get(`/api/documents/${documentId}`).set('Authorization', `Bearer ${tokenB}`).expect(200);
    });
  });
});
