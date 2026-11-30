import { PartialType } from '@nestjs/mapped-types';
import { PlaceBidDto } from './place-bid.dto.js';

export class UpdateBidDto extends PartialType(PlaceBidDto) {}
