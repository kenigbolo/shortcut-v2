import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuctionsModule } from '../auctions/auctions.module.js';
import { BidsController } from './bids.controller.js';
import { BidsService } from './bids.service.js';

@Module({
  imports: [
    AuctionsModule,
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 30,
        // E2E suites issue many requests from a single IP; throttling is not
        // what they exercise, and Vitest sets NODE_ENV=test.
        skipIf: () => process.env.NODE_ENV === 'test',
      },
    ]),
  ],
  controllers: [BidsController],
  providers: [BidsService],
})
export class BidsModule {}
