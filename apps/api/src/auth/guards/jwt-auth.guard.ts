import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

const ACCESS_NAMES = ['access_token', 'accessToken', 'access', 'token', 'jwt'];
const REFRESH_NAMES = ['refresh_token', 'refreshToken', 'refresh'];

export function getCookie(req: any, names: string[]): string | undefined {
  const cookies = req?.cookies || {};
  for (const n of names) {
    if (cookies[n]) return cookies[n];
  }
  const header = req?.headers?.cookie;
  if (header) {
    for (const part of header.split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (names.includes(k)) return decodeURIComponent(v.join('='));
    }
  }
  return undefined;
}

export { ACCESS_NAMES, REFRESH_NAMES };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const token = getCookie(request, ACCESS_NAMES);
    if (!token) throw new UnauthorizedException();
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) throw new UnauthorizedException();
    try {
      const payload = jwt.verify(token, secret) as any;
      if (payload?.type !== 'access') throw new UnauthorizedException();
      request.user = { id: payload.sub, role: payload.role, email: payload.email };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
