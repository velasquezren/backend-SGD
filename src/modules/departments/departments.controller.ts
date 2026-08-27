import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '../../common/constants/permissions.js';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator.js';
import { DepartmentsService } from './departments.service.js';
import { CreateDepartmentDto } from './dto/create-department.dto.js';
import { ListDepartmentsQueryDto } from './dto/list-departments-query.dto.js';
import { UpdateDepartmentDto } from './dto/update-department.dto.js';

@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @RequirePermissions(PERMISSIONS.departments.create)
  @Post()
  create(@Body() dto: CreateDepartmentDto) {
    return this.departmentsService.create(dto);
  }

  @RequirePermissions(PERMISSIONS.departments.read)
  @Get()
  findAll(@Query() query: ListDepartmentsQueryDto) {
    return this.departmentsService.findAll(query);
  }

  @RequirePermissions(PERMISSIONS.departments.read)
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.departmentsService.findOne(id);
  }

  @RequirePermissions(PERMISSIONS.departments.update)
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDepartmentDto) {
    return this.departmentsService.update(id, dto);
  }

  // 200 + `{ id }` instead of a bare 204: the global ResponseInterceptor
  // always wraps the body as `{ data, timestamp }`, and a 204 is defined to
  // never carry one — mixing the two would be a spec violation for no
  // benefit. Same convention in roles/users "remove" endpoints.
  @RequirePermissions(PERMISSIONS.departments.delete)
  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.departmentsService.remove(id);
    return { id };
  }
}
