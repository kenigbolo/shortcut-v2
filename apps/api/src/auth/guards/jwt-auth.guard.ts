import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';

const ACCESS_NAMES = ['access_token', 'accessToken', 'access', 'token', 'jwt'];
const REFRESH_NAMES = ['refresh_token', 'refreshToken', 'refresh'];

export function getCookie(req: any, names: string[]): string | undefined {
  const cookies = req?.cookies || {};
  for (const n of names) {
    if (cookies[n]) return cookies[n];
  }
  // fallback parse header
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
  constructor(private reflector?: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = getCookie(request, ACCESS_NAMES);
    if (!token) throw new UnauthorizedException();
    const secret = process.env.JWT_ACCESS_SECRET || 'change-me-access';
    try {
      const payload = jwt.verify(token, secret) as any;
      request.user = { id: payload.sub, role: payload.role, email: payload.email };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
