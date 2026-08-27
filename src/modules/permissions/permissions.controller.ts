import { Controller, Get } from '@nestjs/common';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { PermissionsService } from './permissions.service.js';

@Controller('permissions')
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  /** Lists the full catalog, e.g. to populate a role-editing UI. */
  @RequirePermissions(PERMISSIONS.permissions.read)
  @Get()
  findAll() {
    return this.permissionsService.findAll();
  }
}
