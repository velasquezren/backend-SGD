import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import { AuditLog } from '../../common/decorators/audit-log.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.interface.js';
import { CreateShareDto } from '../sharing/dto/create-share.dto.js';
import { SharingService } from '../sharing/sharing.service.js';
import { CreateFolderDto } from './dto/create-folder.dto.js';
import { ListFoldersQueryDto } from './dto/list-folders-query.dto.js';
import { UpdateFolderDto } from './dto/update-folder.dto.js';
import { FoldersService } from './folders.service.js';

@Controller('folders')
export class FoldersController {
  constructor(
    private readonly foldersService: FoldersService,
    private readonly sharingService: SharingService,
  ) {}

  @AuditLog('folder', PERMISSIONS.folders.create)
  @RequirePermissions(PERMISSIONS.folders.create)
  @Post()
  create(@Body() dto: CreateFolderDto, @CurrentUser() user: AuthenticatedUser) {
    return this.foldersService.create(dto, user);
  }

  @RequirePermissions(PERMISSIONS.folders.read)
  @Get()
  findAll(@Query() query: ListFoldersQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.foldersService.findAll(query, user);
  }

  @RequirePermissions(PERMISSIONS.folders.read)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.foldersService.findOne(id, user);
  }

  @AuditLog('folder', PERMISSIONS.folders.update)
  @RequirePermissions(PERMISSIONS.folders.update)
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFolderDto, @CurrentUser() user: AuthenticatedUser) {
    return this.foldersService.update(id, dto, user);
  }

  // 200 + `{ id }`, not a bare 204 — see departments.controller.ts's comment.
  @AuditLog('folder', PERMISSIONS.folders.delete)
  @RequirePermissions(PERMISSIONS.folders.delete)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    await this.foldersService.remove(id, user);
    return { id };
  }

  // ---- Sharing — see the identical block on DocumentsController for why
  // this lives here rather than a separate `/shares` controller. ----

  @RequirePermissions(PERMISSIONS.folders.update)
  @Get(':id/shares')
  listShares(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.sharingService.listFolderShares(user, id);
  }

  @AuditLog('folder', 'folders:share')
  @RequirePermissions(PERMISSIONS.folders.update)
  @Post(':id/shares')
  share(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateShareDto, @CurrentUser() user: AuthenticatedUser) {
    return this.sharingService.shareFolder(user, id, dto);
  }

  @AuditLog('folder', 'folders:unshare')
  @RequirePermissions(PERMISSIONS.folders.update)
  @Delete(':id/shares/:shareId')
  async unshare(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('shareId', ParseUUIDPipe) shareId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.sharingService.unshareFolder(user, id, shareId);
    return { id: shareId };
  }
}
