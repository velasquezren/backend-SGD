import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import { AuditLog } from '../../common/decorators/audit-log.decorator.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import type { AuthenticatedUser } from '../../common/types/authenticated-user.interface.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /** Any authenticated user can read their own profile — no permission required beyond a valid session. */
  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.findOne(user.id);
  }

  @AuditLog('user', PERMISSIONS.users.create)
  @RequirePermissions(PERMISSIONS.users.create)
  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  @RequirePermissions(PERMISSIONS.users.read)
  @Get()
  findAll(@Query() query: ListUsersQueryDto) {
    return this.usersService.findAll(query);
  }

  // Registered before `:id` — same reasoning as DocumentsController.getStats.
  @RequirePermissions(PERMISSIONS.users.read)
  @Get('stats')
  getStats() {
    return this.usersService.getStats();
  }

  @RequirePermissions(PERMISSIONS.users.read)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.findOne(id);
  }

  /** `role` is just another field here — see docs/adr/0005-fixed-roles.md for why there's no separate "assign role" endpoint. */
  @AuditLog('user', PERMISSIONS.users.update)
  @RequirePermissions(PERMISSIONS.users.update)
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(id, dto);
  }

  @AuditLog('user', PERMISSIONS.users.delete)
  @RequirePermissions(PERMISSIONS.users.delete)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.usersService.remove(id);
    return { id };
  }
}
