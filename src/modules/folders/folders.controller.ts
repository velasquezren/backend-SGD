import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { CreateFolderDto } from './dto/create-folder.dto.js';
import { ListFoldersQueryDto } from './dto/list-folders-query.dto.js';
import { UpdateFolderDto } from './dto/update-folder.dto.js';
import { FoldersService } from './folders.service.js';

@Controller('folders')
export class FoldersController {
  constructor(private readonly foldersService: FoldersService) {}

  @RequirePermissions(PERMISSIONS.folders.create)
  @Post()
  create(@Body() dto: CreateFolderDto) {
    return this.foldersService.create(dto);
  }

  @RequirePermissions(PERMISSIONS.folders.read)
  @Get()
  findAll(@Query() query: ListFoldersQueryDto) {
    return this.foldersService.findAll(query);
  }

  @RequirePermissions(PERMISSIONS.folders.read)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.foldersService.findOne(id);
  }

  @RequirePermissions(PERMISSIONS.folders.update)
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFolderDto) {
    return this.foldersService.update(id, dto);
  }

  // 200 + `{ id }`, not a bare 204 — see departments.controller.ts's comment.
  @RequirePermissions(PERMISSIONS.folders.delete)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.foldersService.remove(id);
    return { id };
  }
}
