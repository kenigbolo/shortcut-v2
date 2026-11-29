import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { ACCESS_NAMES, getCookie } from './jwt-auth.guard.js';

/**
 * Populates `request.user` when a valid access token is present, but never
 * rejects the request. Used on public routes that expose extra data to their
 * owner (e.g. `GET /cargos?owner=me` and reading a non-OPEN listing).
 */
@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const token = getCookie(request, ACCESS_NAMES);
    const secret = process.env.JWT_ACCESS_SECRET;
    if (!token || !secret) return true;

    try {
      const payload = jwt.verify(token, secret) as any;
      if (payload?.type === 'access') {
        request.user = {
          id: payload.sub,
          role: payload.role,
          email: payload.email,
        };
      }
    } catch {
      // Invalid/expired token on a public route: continue as anonymous.
    }
    return true;
  }
}
