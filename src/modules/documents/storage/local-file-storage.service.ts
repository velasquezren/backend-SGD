import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import type { FileStorage, SavedFile } from './file-storage.js';

/** `backend/storage/documents/` — gitignored, not committed. See docs/adr/0004-file-storage.md. */
const STORAGE_ROOT = resolve(process.cwd(), 'storage', 'documents');

@Injectable()
export class LocalFileStorageService implements FileStorage {
  private rootReady: Promise<void> | null = null;

  async save(buffer: Buffer, originalFileName: string): Promise<SavedFile> {
    await this.ensureRoot();
    // Random name on disk — the human-readable original name lives in
    // `Document.fileName`, never in the storage path.
    const storageKey = `${randomUUID()}${extname(originalFileName)}`;
    await writeFile(join(STORAGE_ROOT, storageKey), buffer);
    return { storageKey, size: buffer.byteLength };
  }

  async read(storageKey: string): Promise<Buffer> {
    return readFile(this.resolveSafe(storageKey));
  }

  async delete(storageKey: string): Promise<void> {
    await rm(this.resolveSafe(storageKey), { force: true });
  }

  private async ensureRoot(): Promise<void> {
    this.rootReady ??= mkdir(STORAGE_ROOT, { recursive: true }).then(() => undefined);
    await this.rootReady;
  }

  /** Defense in depth: `storageKey` only ever comes from our own DB rows, never directly from a request, but this closes off path traversal regardless. */
  private resolveSafe(storageKey: string): string {
    const resolved = resolve(STORAGE_ROOT, storageKey);
    if (!resolved.startsWith(STORAGE_ROOT)) {
      throw new Error(`Invalid storage key: ${storageKey}`);
    }
    return resolved;
  }
}
