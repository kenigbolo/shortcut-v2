import { Module } from '@nestjs/common';
import { AuctionsController } from './auctions.controller.js';
import { AuctionEventsService } from './auction-events.service.js';
import { AuctionTransitionsService } from './auction-transitions.service.js';
import { AuctionsService } from './auctions.service.js';

@Module({
  controllers: [AuctionsController],
  providers: [AuctionEventsService, AuctionTransitionsService, AuctionsService],
  exports: [AuctionEventsService, AuctionTransitionsService, AuctionsService],
})
export class AuctionsModule {}
