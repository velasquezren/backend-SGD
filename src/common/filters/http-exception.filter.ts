import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';

interface ErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  timestamp: string;
}

/**
 * Catches every exception thrown in the request pipeline and normalizes it
 * into one JSON shape (`ErrorBody`), so API consumers never have to branch
 * on "is this a Nest HttpException or a raw Error". Use Nest's built-in
 * exceptions in services/controllers (`NotFoundException`,
 * `ConflictException`, `ForbiddenException`, `BadRequestException`, ...) —
 * this filter formats them, it does not replace them with a custom error
 * hierarchy.
 *
 * Anything that is *not* an `HttpException` is logged with its stack trace
 * and reported to the client as a generic 500 — internals are never leaked.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const isHttpException = exception instanceof HttpException;
    const statusCode = isHttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    const body: ErrorBody = {
      statusCode,
      error: isHttpException ? exception.name.replace(/Exception$/, '') : 'InternalServerError',
      message: isHttpException ? extractMessage(exception) : 'An unexpected error occurred',
      path: request.url,
      timestamp: new Date().toISOString(),
    };

    if (!isHttpException) {
      this.logger.error(exception instanceof Error ? exception.stack : exception);
    } else if (statusCode >= 500) {
      this.logger.error(body.message);
    }

    response.status(statusCode).json(body);
  }
}

function extractMessage(exception: HttpException): string | string[] {
  const payload = exception.getResponse();
  if (typeof payload === 'string') return payload;
  if (typeof payload === 'object' && payload !== null && 'message' in payload) {
    return (payload as { message: string | string[] }).message;
  }
  return exception.message;
}
