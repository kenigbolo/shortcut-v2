import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Role } from '@prisma/client';
import { Roles } from './decorators/roles.decorator.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { CurrentUser } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';
import { getCookie, REFRESH_NAMES } from './guards/jwt-auth.guard.js';

const isDev = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
const isProd = !isDev;

function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  const base = { httpOnly: true, secure: isProd, sameSite: 'strict' as const, path: '/' };
  res.cookie('access_token', accessToken, { ...base, maxAge: 15 * 60 * 1000 });
  res.cookie('accessToken', accessToken, { ...base, maxAge: 15 * 60 * 1000 });
  res.cookie('token', accessToken, { ...base, maxAge: 15 * 60 * 1000 });
  res.cookie('jwt', accessToken, { ...base, maxAge: 15 * 60 * 1000 });
  res.cookie('refresh_token', refreshToken, { ...base, maxAge: 7 * 24 * 60 * 60 * 1000 });
  res.cookie('refreshToken', refreshToken, { ...base, maxAge: 7 * 24 * 60 * 60 * 1000 });
  res.cookie('refresh', refreshToken, { ...base, maxAge: 7 * 24 * 60 * 60 * 1000 });
}

function clearAuthCookies(res: Response) {
  const base = { httpOnly: true, secure: isProd, sameSite: 'strict' as const, path: '/' };
  for (const n of ['access_token','accessToken','access','token','jwt']) res.clearCookie(n, base);
  for (const n of ['refresh_token','refreshToken','refresh']) res.clearCookie(n, base);
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('register')
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response) {
    const result: any = await this.auth.register(dto as any);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    const { passwordHash: _passwordHash, accessToken: _accessToken, refreshToken: _refreshToken, ...rest } = result;
    return { ...rest, id: result.id };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const result: any = await this.auth.login(dto as any);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    const { passwordHash: _passwordHash, accessToken: _accessToken, refreshToken: _refreshToken, ...rest } = result;
    return rest;
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = getCookie(req, REFRESH_NAMES.concat(['refresh_token', 'refreshToken']));
    const tokens = await this.auth.refresh(token as string);
    setAuthCookies(res, tokens.accessToken, tokens.refreshToken);
    return { ok: true };
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = getCookie(req, REFRESH_NAMES.concat(['refresh_token', 'refreshToken']));
    await this.auth.logout(token);
    clearAuthCookies(res);
    return { ok: true };
  }
}

@Controller('users')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() user: any) {
    const dbUser = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser) return null;
    const { passwordHash: _passwordHash, ...rest } = dbUser as any;
    return rest;
  }

  @Roles(Role.ADMIN)
  @Get('admin-only')
  adminOnly() {
    return { ok: true };
  }
}
