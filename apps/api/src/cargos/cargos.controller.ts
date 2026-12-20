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
import { CargosService } from './cargos.service.js';
import { OptimizerService } from '../optimizer/optimizer.service.js';
import { CreateCargoDto } from './dto/create-cargo.dto.js';
import { UpdateCargoDto } from './dto/update-cargo.dto.js';
import { ListCargosDto } from './dto/list-cargos.dto.js';

@Controller('cargos')
export class CargosController {
  constructor(
    private readonly cargos: CargosService,
    private readonly optimizer: OptimizerService,
  ) {}

  @Post()
  @Roles(Role.CARGO_OWNER)
  create(@CurrentUser() user: any, @Body() dto: CreateCargoDto) {
    return this.cargos.create(user.id, dto);
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get()
  findAll(@Query() query: ListCargosDto, @CurrentUser() user: any) {
    return this.cargos.findAll(query, user?.id);
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id/matches')
  getMatches(
    @Param('id') id: string,
    @Query('refresh') refresh?: string,
    @CurrentUser() user?: any,
  ) {
    return this.optimizer.getCargoMatches(id, {
      refresh: refresh === '1' || refresh === 'true',
      userId: user?.id,
      role: user?.role,
    });
  }

  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.cargos.findOne(id, user?.id, user?.role);
  }

  @Patch(':id')
  @Roles(Role.CARGO_OWNER)
  update(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() dto: UpdateCargoDto,
  ) {
    return this.cargos.update(id, user.id, dto);
  }

  @Delete(':id')
  @Roles(Role.CARGO_OWNER)
  cancel(@CurrentUser() user: any, @Param('id') id: string) {
    return this.cargos.cancel(id, user.id);
  }
}
