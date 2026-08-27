export interface SavedFile {
  storageKey: string;
  size: number;
}

/**
 * Where document bytes actually live. `LocalFileStorageService` is the only
 * implementation today (local disk — see docs/adr/0004-file-storage.md);
 * this interface exists so a later move to S3-compatible storage is a new
 * class + one provider binding in `DocumentsModule`, not a rewrite of
 * `DocumentsService`. Kept intentionally small (3 methods) — this isn't a
 * generic abstraction, it's a seam at the one boundary we already know will
 * move.
 */
export interface FileStorage {
  save(buffer: Buffer, originalFileName: string): Promise<SavedFile>;
  read(storageKey: string): Promise<Buffer>;
  delete(storageKey: string): Promise<void>;
}

/** DI token — `FileStorage` is an interface, which doesn't exist at runtime, so Nest needs a token to inject by. */
export const FILE_STORAGE = Symbol('FILE_STORAGE');
