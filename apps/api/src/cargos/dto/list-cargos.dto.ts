import { Transform, TransformFnParams } from 'class-transformer';
import {
  IsDateString,
  IsDecimal,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { CargoStatus, CargoType } from '@prisma/client';

/** Coerces integer-looking query strings to numbers; see ports DTO for rationale. */
const toInt = ({ value }: TransformFnParams): unknown => {
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    return Number(value);
  }
  return value;
};

export class ListCargosDto {
  @IsOptional()
  @IsString()
  presentPort?: string;

  @IsOptional()
  @IsString()
  destinationPort?: string;

  @IsOptional()
  @IsEnum(CargoType)
  type?: CargoType;

  @IsOptional()
  @IsDecimal()
  minWeight?: string;

  @IsOptional()
  @IsDecimal()
  maxWeight?: string;

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;

  @IsOptional()
  @IsEnum(CargoStatus)
  status?: CargoStatus;

  @IsOptional()
  @IsIn(['me'])
  owner?: 'me';

  @IsOptional()
  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number = 1;

  @IsOptional()
  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
