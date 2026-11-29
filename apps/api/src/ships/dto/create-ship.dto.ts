import { Type } from 'class-transformer';
import {
  IsDate,
  IsDecimal,
  IsEnum,
  IsOptional,
  IsString,
} from 'class-validator';
import { ShipType } from '@prisma/client';
import { IsDecimalMin, IsFutureDate } from './ship-validators.js';

/**
 * Fields shared by create and update. Keeping the date check out of this base
 * class lets `UpdateShipDto` skip future-date validation (decision #6).
 */
export class ShipFieldsDto {
  @IsDecimal()
  @IsDecimalMin(0.001)
  grossTonne!: string;

  @IsDecimal()
  @IsDecimalMin(0.001)
  deadWeight!: string;

  @IsOptional()
  @IsString()
  imo?: string;

  @IsEnum(ShipType)
  type!: ShipType;

  @IsString()
  presentPortId!: string;

  @IsOptional()
  @IsString()
  destinationPortId?: string | null;

  @Type(() => Date)
  @IsDate()
  departureDate!: Date;

  @IsDecimal()
  @IsDecimalMin(0.001)
  availableSpace!: string;

  @IsOptional()
  @IsDecimal()
  @IsDecimalMin(0)
  price?: string;
}

export class CreateShipDto extends ShipFieldsDto {
  @Type(() => Date)
  @IsFutureDate()
  declare departureDate: Date;
}
