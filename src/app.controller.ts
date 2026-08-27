import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service.js';
import { Public } from './common/decorators/public.decorator.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  /** Unauthenticated liveness check, e.g. for a load balancer or `docker compose` healthcheck. */
  @Public()
  @Get('health')
  getHealth() {
    return this.appService.getHealth();
  }
}
