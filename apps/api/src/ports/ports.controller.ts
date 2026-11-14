import { Controller, Get, Query } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator.js';
import { PortsService } from './ports.service.js';
import { ListPortsDto } from './dto/list-ports.dto.js';

@Controller('ports')
export class PortsController {
  constructor(private readonly ports: PortsService) {}

  @Public()
  @Get()
  findAll(@Query() query: ListPortsDto) {
    return this.ports.findAll(query);
  }
}
