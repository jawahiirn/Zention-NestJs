import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly httpAdapterHost: HttpAdapterHost) { }

  catch(exception: unknown, host: ArgumentsHost): void {
    // In certain situations `httpAdapter` might not be available in the
    // constructor method, thus we should resolve it here.
    const { httpAdapter } = this.httpAdapterHost;

    const ctx = host.switchToHttp();
    const httpStatus =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const responseBody = {
      statusCode: httpStatus,
      timestamp: new Date().toISOString(),
      path: httpAdapter.getRequestUrl(ctx.getRequest()),
      message:
        (exception as any)?.response?.message ||
        (exception as any)?.message ||
        'Internal server error',
      error: (exception as any)?.response?.error || (exception as any)?.name || 'Error',
    };

    // Log 5xx errors as errors, others as warnings/info based on preference
    if (httpStatus >= 500) {
      this.logger.error(
        `[${httpStatus}] ${responseBody.path}: ${JSON.stringify(exception)}`,
        (exception as Error).stack,
      );
    } else {
      this.logger.warn(`[${httpStatus}] ${responseBody.path}: ${responseBody.message}`);
    }

    // Details of unexpected errors stay in the server log.
    if (!(exception instanceof HttpException)) {
      responseBody.message = 'Internal server error';
      responseBody.error = 'Error';
    }

    httpAdapter.reply(ctx.getResponse(), responseBody, httpStatus);
  }
}
