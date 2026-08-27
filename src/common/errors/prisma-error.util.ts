import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Every module's `create`/`update` follows the same
 * `try { ... } catch (error) { rethrowPrismaWriteError(error, { ... }) }`
 * shape — see `modules/departments/departments.service.ts` for the
 * reference usage. Keeping the Prisma error code → HTTP exception mapping
 * in one place means a future module never has to rediscover which code is
 * "unique constraint" (P2002) vs "foreign key" (P2003).
 */
export function rethrowPrismaWriteError(
  error: unknown,
  messages: { unique?: string; foreignKey?: string } = {},
): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      const fields = (error.meta?.target as string[] | undefined)?.join(', ');
      throw new ConflictException(messages.unique ?? `Duplicate value${fields ? ` for: ${fields}` : ''}`);
    }
    if (error.code === 'P2003') {
      throw new BadRequestException(messages.foreignKey ?? 'Referenced record does not exist');
    }
  }
  throw error;
}
