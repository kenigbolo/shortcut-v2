import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { BidView } from '../auctions/auctions.service.js';
import { BidsService, BidMineItem } from './bids.service.js';
import { PlaceBidDto } from './dto/place-bid.dto.js';
import { UpdateBidDto } from './dto/update-bid.dto.js';

@Controller()
export class BidsController {
  constructor(private readonly bids: BidsService) {}

  @Post('auctions/:id/bids')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  place(
    @Param('id') auctionId: string,
    @CurrentUser() user: { id: string; role: string },
    @Body() dto: PlaceBidDto,
  ): Promise<BidView> {
    return this.bids.place(user, auctionId, dto);
  }

  @Patch('bids/:id')
  update(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: string },
    @Body() dto: UpdateBidDto,
  ): Promise<BidView> {
    return this.bids.update(user, id, dto);
  }

  @Delete('bids/:id')
  withdraw(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: string },
  ): Promise<BidView> {
    return this.bids.withdraw(user, id);
  }

  @Get('bids/mine')
  mine(@CurrentUser() user: { id: string }): Promise<BidMineItem[]> {
    return this.bids.mine(user.id);
  }
}
