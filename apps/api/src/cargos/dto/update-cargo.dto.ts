import { PartialType } from '@nestjs/mapped-types';
import { IsEnum, IsOptional } from 'class-validator';
import { CargoStatus } from '@prisma/client';
import { CargoFieldsDto } from './create-cargo.dto.js';

export class UpdateCargoDto extends PartialType(CargoFieldsDto) {
  @IsOptional()
  @IsEnum(CargoStatus)
  status?: CargoStatus;
}
