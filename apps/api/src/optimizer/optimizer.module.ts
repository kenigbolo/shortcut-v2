import { Module } from '@nestjs/common';
import { OptimizerClient } from './optimizer.client.js';
import { OptimizerService } from './optimizer.service.js';

@Module({
  providers: [OptimizerClient, OptimizerService],
  exports: [OptimizerService],
})
export class OptimizerModule {}
