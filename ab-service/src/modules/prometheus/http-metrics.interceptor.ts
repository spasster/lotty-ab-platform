import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { InjectMetric } from '@willsoto/nestjs-prometheus';
import { Counter, Histogram } from 'prom-client';
import {
  HTTP_REQUESTS_TOTAL,
  HTTP_REQUEST_DURATION,
} from './metrics.providers';

interface RequestLike {
  method: string;
  route?: { path: string };
  url: string;
}

interface ResponseLike {
  statusCode: number;
}

@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  constructor(
    @InjectMetric(HTTP_REQUESTS_TOTAL)
    private readonly httpRequestsTotal: Counter<string>,
    @InjectMetric(HTTP_REQUEST_DURATION)
    private readonly httpRequestDuration: Histogram<string>,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<RequestLike>();
    const method = req.method;

    // Normalize path to avoid high-cardinality (replace ObjectIDs and UUIDs)
    const rawPath: string = req.route?.path ?? req.url;
    const path = rawPath
      .replace(/[0-9a-fA-F]{24}/g, ':id')
      .replace(
        /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g,
        ':uuid',
      );

    const startTime = process.hrtime.bigint();

    return next.handle().pipe(
      tap({
        next: () => {
          const res = context.switchToHttp().getResponse<ResponseLike>();
          const statusCode = String(res.statusCode);
          const durationSec = Number(process.hrtime.bigint() - startTime) / 1e9;

          this.httpRequestsTotal.inc({ method, path, status: statusCode });
          this.httpRequestDuration.observe({ method, path }, durationSec);
        },
        error: (err: unknown) => {
          const status =
            err &&
            typeof err === 'object' &&
            'status' in err &&
            typeof (err as { status: number }).status === 'number'
              ? (err as { status: number }).status
              : 500;
          const statusCode = String(status);
          const durationSec = Number(process.hrtime.bigint() - startTime) / 1e9;

          this.httpRequestsTotal.inc({ method, path, status: statusCode });
          this.httpRequestDuration.observe({ method, path }, durationSec);
        },
      }),
    );
  }
}
