import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { CreateRatingDto } from './dto/create-rating.dto.js';
import { DealReasonDto } from './dto/deal-reason.dto.js';
import { DealView, DealsService } from './deals.service.js';

@Controller('deals')
export class DealsController {
  constructor(private readonly deals: DealsService) {}

  @Get()
  list(
    @Query('participant') participant: string | undefined,
    @CurrentUser() user: { id: string },
  ): Promise<DealView[]> {
    if (participant !== 'me') {
      throw new BadRequestException('participant=me is required');
    }
    return this.deals.listForParticipant(user.id);
  }

  @Get(':id')
  get(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ): Promise<DealView> {
    return this.deals.get(id, user.id);
  }

  @Patch(':id/reject')
  reject(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: DealReasonDto,
  ): Promise<DealView> {
    return this.deals.reject(id, user.id, dto.reason);
  }

  @Patch(':id/complete')
  complete(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ): Promise<DealView> {
    return this.deals.complete(id, user.id);
  }

  @Patch(':id/cancel')
  cancel(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: DealReasonDto,
  ): Promise<DealView> {
    return this.deals.cancel(id, user.id, dto.reason);
  }

  @Post(':id/ratings')
  rate(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
    @Body() dto: CreateRatingDto,
  ): Promise<DealView> {
    return this.deals.createRating(id, user.id, dto);
  }
}
