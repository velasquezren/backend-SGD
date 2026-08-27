// CLI-only config (`prisma migrate`, `prisma studio`, `prisma db seed`).
// The running application never reads this file — see
// `src/database/prisma/prisma.service.ts`, which builds its own
// `@prisma/adapter-pg` connection from `ConfigService`. Keeping these two
// paths separate is intentional (Prisma 7 driver-adapter model); see
// docs/adr/0001-database-and-orm.md.
import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
