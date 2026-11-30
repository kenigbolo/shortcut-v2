import { Controller, MessageEvent, Param, Sse, UseGuards } from '@nestjs/common';
import { Observable } from 'rxjs';
import { Public } from '../auth/decorators/public.decorator.js';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard.js';
import { AuctionEventsService } from './auction-events.service.js';

@Controller('auctions')
export class AuctionsController {
  constructor(private readonly events: AuctionEventsService) {}

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Sse(':id/events')
  stream(@Param('id') id: string): Observable<MessageEvent> {
    return this.events.stream(id);
  }
}
