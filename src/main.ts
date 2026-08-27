import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { setupApp } from './app.setup.js';
import type { AppConfigType } from './config/configuration.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  setupApp(app);

  const configService = app.get(ConfigService);
  const { port } = configService.get<AppConfigType>('app')!;

  await app.listen(port);
  Logger.log(`SGD Montalvo API listening on http://localhost:${port}/api`, 'Bootstrap');
}
await bootstrap();
