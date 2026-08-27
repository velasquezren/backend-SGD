import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { map } from 'rxjs';

export interface ApiResponse<T> {
  data: T;
  timestamp: string;
}

/**
 * Wraps every successful controller return value in `{ data, timestamp }`,
 * mirroring the `{ statusCode, error, message, ... }` shape
 * `HttpExceptionFilter` uses for errors — API consumers always know where
 * to look. Paginated endpoints return `PaginatedResponseDto` (see
 * `common/dto/paginated-response.dto.ts`) as `data`, so its `items`/`meta`
 * end up at `data.items` / `data.meta`.
 */
@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, ApiResponse<T>> {
  intercept(_context: ExecutionContext, next: CallHandler<T>): Observable<ApiResponse<T>> {
    return next.handle().pipe(map((data) => ({ data, timestamp: new Date().toISOString() })));
  }
}
