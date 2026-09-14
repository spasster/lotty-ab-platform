import { Module } from '@nestjs/common';
import { TargetingDslService } from './targeting-dsl.service';
import { TargetingDslController } from './targeting-dsl.controller';

@Module({
  controllers: [TargetingDslController],
  providers: [TargetingDslService],
  exports: [TargetingDslService],
})
export class TargetingDslModule {}
