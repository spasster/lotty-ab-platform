import { Module } from '@nestjs/common';
import { PrometheusModule as PromModule } from '@willsoto/nestjs-prometheus';
import { metricsProviders } from './metrics.providers';
import { HttpMetricsInterceptor } from './http-metrics.interceptor';

@Module({
  imports: [
    PromModule.register({
      path: '/metrics',
      defaultMetrics: {
        enabled: true,
      },
    }),
  ],
  providers: [...metricsProviders, HttpMetricsInterceptor],
  exports: [...metricsProviders, HttpMetricsInterceptor],
})
export class AppPrometheusModule {}
