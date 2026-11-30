import { Module } from '@nestjs/common';
import { AuctionsController } from './auctions.controller.js';
import { AuctionEventsService } from './auction-events.service.js';
import { AuctionTransitionsService } from './auction-transitions.service.js';

@Module({
  controllers: [AuctionsController],
  providers: [AuctionEventsService, AuctionTransitionsService],
  exports: [AuctionEventsService, AuctionTransitionsService],
})
export class AuctionsModule {}
