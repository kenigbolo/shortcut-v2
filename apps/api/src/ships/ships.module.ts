import { Module } from '@nestjs/common';
import { AuctionsModule } from '../auctions/auctions.module.js';
import { OptimizerModule } from '../optimizer/optimizer.module.js';
import { ShipsController } from './ships.controller.js';
import { ShipsService } from './ships.service.js';

@Module({
  imports: [AuctionsModule, OptimizerModule],
  controllers: [ShipsController],
  providers: [ShipsService],
  exports: [ShipsService],
})
export class ShipsModule {}
