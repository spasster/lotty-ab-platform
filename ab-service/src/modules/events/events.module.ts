import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EventType, EventTypeSchema } from './schemas/event-type.schema';
import { EventsService } from './events.service';
import { EventsController } from './events.controller';
import { EventTypesController } from './event-types.controller';
import { AppPrometheusModule } from '../prometheus/prometheus.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: EventType.name, schema: EventTypeSchema },
    ]),
    AppPrometheusModule,
  ],
  controllers: [EventsController, EventTypesController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
