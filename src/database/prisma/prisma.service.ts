import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import type { DatabaseConfigType } from '../../config/configuration.js';

/**
 * Thin wrapper around `PrismaClient` wired into Nest's lifecycle. Every
 * module injects this instead of instantiating its own client — see
 * `PrismaModule`, which is `@Global()` so this is the only Prisma instance
 * in the whole app.
 *
 * Prisma 7 has no bundled query engine binary by default: the connection is
 * made through an explicit driver adapter (`@prisma/adapter-pg`) built from
 * `DATABASE_URL`. The `prisma` CLI (migrate/studio/seed) gets the same URL
 * independently from `prisma.config.ts` — the two are not related at
 * runtime, see docs/adr/0001-database-and-orm.md.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(configService: ConfigService) {
    const { url } = configService.get<DatabaseConfigType>('database')!;
    super({ adapter: new PrismaPg({ connectionString: url }) });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Connected to the database');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
