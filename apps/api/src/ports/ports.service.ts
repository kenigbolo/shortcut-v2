import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ListPortsDto } from './dto/list-ports.dto.js';

@Injectable()
export class PortsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ListPortsDto) {
    const limit = Math.min(
      100,
      Math.max(1, query.take ?? query.limit ?? query.pageSize ?? query.perPage ?? 20),
    );

    let skip = 0;
    if (query.skip !== undefined) skip = query.skip;
    else if (query.offset !== undefined) skip = query.offset;
    else if (query.page !== undefined) skip = (Math.max(1, query.page) - 1) * limit;

    return this.prisma.port.findMany({
      skip,
      take: limit,
      orderBy: { name: 'asc' },
    });
  }
}
