import { Module } from '@nestjs/common';
import { AuctionsController } from './auctions.controller.js';
import { AuctionEventsService } from './auction-events.service.js';

@Module({
  controllers: [AuctionsController],
  providers: [AuctionEventsService],
  exports: [AuctionEventsService],
})
export class AuctionsModule {}
