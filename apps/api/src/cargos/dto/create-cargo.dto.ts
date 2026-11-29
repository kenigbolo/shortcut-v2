import { Type } from 'class-transformer';
import {
  IsDate,
  IsDecimal,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { CargoType } from '@prisma/client';
import { IsDecimalMin, IsFutureDate } from './cargo-validators.js';

/**
 * Fields shared by create and update. Keeping the date check out of this base
 * class lets `UpdateCargoDto` skip future-date validation (decision #6).
 */
export class CargoFieldsDto {
  @IsDecimal()
  @IsDecimalMin(0.001)
  weight!: string;

  @IsOptional()
  @IsDecimal()
  @IsDecimalMin(0)
  volume?: string;

  @IsOptional()
  @IsDecimal()
  @IsDecimalMin(0)
  density?: string;

  @IsEnum(CargoType)
  type!: CargoType;

  @IsString()
  presentPortId!: string;

  @IsString()
  destinationPortId!: string;

  @Type(() => Date)
  @IsDate()
  arrivalDate!: Date;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class CreateCargoDto extends CargoFieldsDto {
  @Type(() => Date)
  @IsFutureDate()
  declare arrivalDate: Date;
}
