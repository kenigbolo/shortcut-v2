import { Body, Controller, ForbiddenException, Get, Param, Patch } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { Role } from '@prisma/client';
import { UsersService } from './users.service.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  async me(@CurrentUser() user: any) {
    return this.users.getMe(user.id);
  }

  @Patch('me/profile')
  async updateMyProfile(@CurrentUser() user: any, @Body() dto: UpdateProfileDto) {
    return this.users.updateProfile(user.id, dto);
  }

  @Patch(':id/profile')
  async updateProfileById(@CurrentUser() user: any, @Param('id') id: string, @Body() dto: UpdateProfileDto) {
    if (id !== user.id) throw new ForbiddenException();
    return this.users.updateProfile(user.id, dto);
  }

  @Roles(Role.ADMIN)
  @Get('admin-only')
  adminOnly() {
    return { ok: true };
  }

  @Public()
  @Get(':id')
  async getPublic(@Param('id') id: string) {
    return this.users.getPublic(id);
  }
}
