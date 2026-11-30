import { IsDecimal, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class PlaceBidDto {
  /** Positive amount, at most 2 decimals. String to preserve precision. */
  @IsDecimal()
  @Matches(/^(?!0+(?:\.0+)?$)\d{1,10}(?:\.\d{1,2})?$/)
  price!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
