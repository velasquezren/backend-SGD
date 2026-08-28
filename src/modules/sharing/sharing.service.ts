import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { DocumentShare, FolderShare } from '@prisma/client';
import { rethrowPrismaWriteError } from '../../common/errors/prisma-error.util.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.interface.js';
import { PrismaService } from '../../database/prisma/prisma.service.js';
import type { CreateShareDto } from './dto/create-share.dto.js';

/** `getAccessibleFolderIds` returns this instead of every folder id for an admin — cheaper (no query at all) and lets every caller skip filtering entirely rather than special-casing "the list happens to contain everything." */
export const ALL_FOLDERS = 'ALL' as const;
export type AccessibleFolders = string[] | typeof ALL_FOLDERS;

interface MinimalFolder {
  id: string;
  parentId: string | null;
  departmentId: string | null;
}

/**
 * The one place department-scoped visibility is computed — see
 * docs/adr/0006-department-scoped-visibility.md for the model this
 * implements. `DocumentsService`/`FoldersService` call in here for every
 * read (`findAll`'s `where`, `findOne`'s existence-vs-403-vs-404 check);
 * nothing here reaches back into those services — this module has no
 * dependency on `documents`/`folders`, they depend on it (avoids a cycle).
 */
@Injectable()
export class SharingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Owning department (or ADMINISTRADOR) — the only thing that gates writes (update/delete/share management). A share never grants this, by design. */
  isOwner(user: AuthenticatedUser, resourceDepartmentId: string | null): boolean {
    return user.role === 'ADMINISTRADOR' || (resourceDepartmentId !== null && resourceDepartmentId === user.departmentId);
  }

  /**
   * Every folder id the user may read: their own department's folders,
   * every folder shared with them directly (by department or by user id),
   * and every descendant of either — walked in memory over the full
   * folder list, same technique `FoldersService.assertNotDescendant`
   * already uses for cycle prevention. See this module's own doc-comment
   * and the ADR for why this isn't a recursive SQL query or a
   * materialized-path column.
   */
  async getAccessibleFolderIds(user: AuthenticatedUser): Promise<AccessibleFolders> {
    if (user.role === 'ADMINISTRADOR') return ALL_FOLDERS;

    const [folders, shares] = await Promise.all([
      this.prisma.folder.findMany({
        where: { deletedAt: null },
        select: { id: true, parentId: true, departmentId: true },
      }),
      this.prisma.folderShare.findMany({
        where: { OR: [{ departmentId: user.departmentId ?? undefined }, { userId: user.id }] },
        select: { folderId: true },
      }),
    ]);

    return this.expandToDescendants(folders, this.rootAccessibleIds(folders, shares.map((s) => s.folderId), user));
  }

  /** Documents shared directly (not via a folder) with the user's department or the user themself. */
  async getDirectlySharedDocumentIds(user: AuthenticatedUser): Promise<string[]> {
    if (user.role === 'ADMINISTRADOR') return [];
    const shares = await this.prisma.documentShare.findMany({
      where: { OR: [{ departmentId: user.departmentId ?? undefined }, { userId: user.id }] },
      select: { documentId: true },
    });
    return shares.map((s) => s.documentId);
  }

  async canReadDocument(
    user: AuthenticatedUser,
    document: { id: string; departmentId: string | null; folderId: string | null },
  ): Promise<boolean> {
    if (this.isOwner(user, document.departmentId)) return true;

    const directShare = await this.prisma.documentShare.findFirst({
      where: { documentId: document.id, OR: [{ departmentId: user.departmentId ?? undefined }, { userId: user.id }] },
      select: { id: true },
    });
    if (directShare) return true;

    if (!document.folderId) return false;
    const accessibleFolders = await this.getAccessibleFolderIds(user);
    return accessibleFolders === ALL_FOLDERS || accessibleFolders.includes(document.folderId);
  }

  async canReadFolder(user: AuthenticatedUser, folder: { id: string; departmentId: string | null }): Promise<boolean> {
    if (this.isOwner(user, folder.departmentId)) return true;
    const accessibleFolders = await this.getAccessibleFolderIds(user);
    return accessibleFolders === ALL_FOLDERS || accessibleFolders.includes(folder.id);
  }

  /**
   * Used by `DocumentsService.create` when uploading into a folder — read
   * access to a folder (e.g. via a share) isn't enough to put a new
   * document inside it, sharing is read-only by design. Kept here rather
   * than duplicated in `DocumentsService` (which has no reason to depend
   * on `FoldersModule` otherwise) since this module already owns every
   * folder-ownership check.
   */
  async assertCanWriteToFolder(user: AuthenticatedUser, folderId: string): Promise<void> {
    const folder = await this.prisma.folder.findFirst({ where: { id: folderId, deletedAt: null }, select: { id: true, departmentId: true } });
    if (!folder || !this.isOwner(user, folder.departmentId)) {
      throw new NotFoundException(`Folder "${folderId}" not found`);
    }
  }

  // ---- Document shares ----------------------------------------------

  async shareDocument(actor: AuthenticatedUser, documentId: string, dto: CreateShareDto): Promise<DocumentShare> {
    const document = await this.getOwnedDocumentOrThrow(actor, documentId);
    this.assertExactlyOneTarget(dto);
    try {
      return await this.prisma.documentShare.create({
        data: { documentId: document.id, departmentId: dto.departmentId, userId: dto.userId, sharedById: actor.id },
      });
    } catch (error) {
      rethrowPrismaWriteError(error, { unique: 'This document is already shared with that target' });
    }
  }

  async unshareDocument(actor: AuthenticatedUser, documentId: string, shareId: string): Promise<void> {
    await this.getOwnedDocumentOrThrow(actor, documentId);
    await this.prisma.documentShare.deleteMany({ where: { id: shareId, documentId } });
  }

  async listDocumentShares(actor: AuthenticatedUser, documentId: string): Promise<DocumentShare[]> {
    await this.getOwnedDocumentOrThrow(actor, documentId);
    return this.prisma.documentShare.findMany({ where: { documentId }, orderBy: { createdAt: 'desc' } });
  }

  // ---- Folder shares ---------------------------------------------------

  async shareFolder(actor: AuthenticatedUser, folderId: string, dto: CreateShareDto): Promise<FolderShare> {
    const folder = await this.getOwnedFolderOrThrow(actor, folderId);
    this.assertExactlyOneTarget(dto);
    try {
      return await this.prisma.folderShare.create({
        data: { folderId: folder.id, departmentId: dto.departmentId, userId: dto.userId, sharedById: actor.id },
      });
    } catch (error) {
      rethrowPrismaWriteError(error, { unique: 'This folder is already shared with that target' });
    }
  }

  async unshareFolder(actor: AuthenticatedUser, folderId: string, shareId: string): Promise<void> {
    await this.getOwnedFolderOrThrow(actor, folderId);
    await this.prisma.folderShare.deleteMany({ where: { id: shareId, folderId } });
  }

  async listFolderShares(actor: AuthenticatedUser, folderId: string): Promise<FolderShare[]> {
    await this.getOwnedFolderOrThrow(actor, folderId);
    return this.prisma.folderShare.findMany({ where: { folderId }, orderBy: { createdAt: 'desc' } });
  }

  // ---- private -----------------------------------------------------

  private assertExactlyOneTarget(dto: CreateShareDto): void {
    if ((!dto.departmentId && !dto.userId) || (dto.departmentId && dto.userId)) {
      throw new BadRequestException('Provide exactly one of departmentId or userId');
    }
  }

  /** Only the owning department (or ADMINISTRADOR) may manage a resource's shares — a recipient of a share can never re-share it themself. 404, not 403, when the document doesn't exist or isn't visible at all — same "don't confirm existence" reasoning as `findOne` elsewhere in this module. */
  private async getOwnedDocumentOrThrow(actor: AuthenticatedUser, documentId: string): Promise<{ id: string; departmentId: string | null }> {
    const document = await this.prisma.document.findFirst({
      where: { id: documentId, deletedAt: null },
      select: { id: true, departmentId: true, folderId: true },
    });
    if (!document || !(await this.canReadDocument(actor, document))) {
      throw new NotFoundException(`Document "${documentId}" not found`);
    }
    if (!this.isOwner(actor, document.departmentId)) {
      throw new NotFoundException(`Document "${documentId}" not found`);
    }
    return document;
  }

  private async getOwnedFolderOrThrow(actor: AuthenticatedUser, folderId: string): Promise<{ id: string; departmentId: string | null }> {
    const folder = await this.prisma.folder.findFirst({
      where: { id: folderId, deletedAt: null },
      select: { id: true, departmentId: true },
    });
    if (!folder || !(await this.canReadFolder(actor, folder))) {
      throw new NotFoundException(`Folder "${folderId}" not found`);
    }
    if (!this.isOwner(actor, folder.departmentId)) {
      throw new NotFoundException(`Folder "${folderId}" not found`);
    }
    return folder;
  }

  /** Folder ids the user can see the *contents* of without walking descendants yet: their own department's folders, plus every directly-shared folder id. */
  private rootAccessibleIds(folders: MinimalFolder[], directSharedIds: string[], user: AuthenticatedUser): Set<string> {
    const roots = new Set<string>(directSharedIds);
    for (const folder of folders) {
      if (folder.departmentId && folder.departmentId === user.departmentId) roots.add(folder.id);
    }
    return roots;
  }

  private expandToDescendants(folders: MinimalFolder[], roots: Set<string>): string[] {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const childrenByParent = new Map<string, string[]>();
    for (const folder of folders) {
      if (!folder.parentId) continue;
      const siblings = childrenByParent.get(folder.parentId) ?? [];
      siblings.push(folder.id);
      childrenByParent.set(folder.parentId, siblings);
    }

    const accessible = new Set<string>();
    const stack = [...roots];
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (accessible.has(id) || !byId.has(id)) continue;
      accessible.add(id);
      for (const childId of childrenByParent.get(id) ?? []) stack.push(childId);
    }
    return Array.from(accessible);
  }
}
