import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  ExperimentLearning,
  ExperimentLearningSchema,
} from './schemas/experiment-learning.schema';
import {
  ExperimentChangelog,
  ExperimentChangelogSchema,
} from '../experiments/schemas/experiment-changelog.schema';
import { LearningsService } from './learnings.service';
import { LearningsController } from './learnings.controller';
import { GuardrailsModule } from '../guardrails/guardrails.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ExperimentLearning.name, schema: ExperimentLearningSchema },
      {
        name: ExperimentChangelog.name,
        schema: ExperimentChangelogSchema,
      },
    ]),
    GuardrailsModule,
  ],
  controllers: [LearningsController],
  providers: [LearningsService],
  exports: [LearningsService],
})
export class LearningsModule {}
