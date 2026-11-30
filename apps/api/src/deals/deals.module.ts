import { Module } from '@nestjs/common';
import { AuctionsModule } from '../auctions/auctions.module.js';
import { DealsController } from './deals.controller.js';
import { DealsService } from './deals.service.js';

@Module({
  imports: [AuctionsModule],
  controllers: [DealsController],
  providers: [DealsService],
})
export class DealsModule {}
