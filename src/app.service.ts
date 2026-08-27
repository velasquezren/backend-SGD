import { Injectable } from '@nestjs/common';

export interface HealthStatus {
  status: 'ok';
  service: 'sgd-montalvo-backend';
  timestamp: string;
}

@Injectable()
export class AppService {
  getHealth(): HealthStatus {
    return { status: 'ok', service: 'sgd-montalvo-backend', timestamp: new Date().toISOString() };
  }
}
