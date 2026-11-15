import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

async function bootstrap() {
  if (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set');
  }
  const app = await NestFactory.create(AppModule);
  app.use(helmet());
  app.use(cookieParser());
  const origins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (process.env.TRUST_PROXY) {
    const http = app.getHttpAdapter().getInstance();
    if (typeof http?.set === 'function') http.set('trust proxy', process.env.TRUST_PROXY);
  }
  app.enableCors({ origin: origins, credentials: true });
  // Defense-in-depth CSRF mitigation: reject state-changing requests whose
  // Origin header is present but not allow-listed. SameSite=strict cookies are
  // the primary defense; this catches cross-origin browser requests that
  // somehow carry credentials.
  app.use((req: any, res: any, next: any) => {
    const origin = req.headers.origin;
    if (
      origin &&
      req.method !== 'GET' &&
      req.method !== 'HEAD' &&
      req.method !== 'OPTIONS'
    ) {
      if (!origins.includes(origin)) {
        res.status(403).json({ message: 'Forbidden origin' });
        return;
      }
    }
    next();
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
