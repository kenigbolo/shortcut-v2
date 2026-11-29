import { PartialType } from '@nestjs/mapped-types';
import { IsEnum, IsOptional } from 'class-validator';
import { ShipStatus } from '@prisma/client';
import { ShipFieldsDto } from './create-ship.dto.js';

export class UpdateShipDto extends PartialType(ShipFieldsDto) {
  @IsOptional()
  @IsEnum(ShipStatus)
  status?: ShipStatus;
}
