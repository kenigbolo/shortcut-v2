import {
  Controller,
  Get,
  MessageEvent,
  Param,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard.js';
import { AuctionEventsService } from './auction-events.service.js';
import { AuctionsService } from './auctions.service.js';

@Controller('auctions')
export class AuctionsController {
  constructor(
    private readonly events: AuctionEventsService,
    private readonly auctions: AuctionsService,
  ) {}

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id')
  summary(
    @Param('id') id: string,
    @CurrentUser() user: { id: string; role: string },
  ) {
    return this.auctions.summary(
      id,
      user ? { id: user.id, role: user.role } : undefined,
    );
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Sse(':id/events')
  stream(@Param('id') id: string): Observable<MessageEvent> {
    return this.events.stream(id);
  }
}
