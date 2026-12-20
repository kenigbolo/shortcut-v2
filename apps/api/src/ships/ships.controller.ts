import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard.js';
import { ShipsService } from './ships.service.js';
import { OptimizerService } from '../optimizer/optimizer.service.js';
import { CreateShipDto } from './dto/create-ship.dto.js';
import { UpdateShipDto } from './dto/update-ship.dto.js';
import { ListShipsDto } from './dto/list-ships.dto.js';

@Controller('ships')
export class ShipsController {
  constructor(
    private readonly ships: ShipsService,
    private readonly optimizer: OptimizerService,
  ) {}

  @Post()
  @Roles(Role.SHIP_OWNER)
  create(@CurrentUser() user: any, @Body() dto: CreateShipDto) {
    return this.ships.create(user.id, dto);
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  findAll(@Query() query: ListShipsDto, @CurrentUser() user: any) {
    return this.ships.findAll(query, user?.id);
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id/matches')
  getMatches(
    @Param('id') id: string,
    @Query('refresh') refresh?: string,
    @CurrentUser() user?: any,
  ) {
    return this.optimizer.getShipMatches(id, {
      refresh: refresh === '1' || refresh === 'true',
      userId: user?.id,
      role: user?.role,
    });
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.ships.findOne(id, user?.id, user?.role);
  }

  @Patch(':id')
  @Roles(Role.SHIP_OWNER)
  update(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: UpdateShipDto,
  ) {
    return this.ships.update(id, user.id, dto);
  }

  @Delete(':id')
  @Roles(Role.SHIP_OWNER)
  cancel(@CurrentUser() user: any, @Param('id') id: string) {
    return this.ships.cancel(id, user.id);
  }
}
