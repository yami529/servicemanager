import { NextRequest, NextResponse } from 'next/server';
import { logger } from './logger';
import { runWithLogContext } from './request-context';
import { verifyToken } from '@/lib/auth/jwt';

export interface RequestLoggerOptions {
  service?: string;
  component?: string;
}

function extractAdminId(request: NextRequest): number | undefined {
  try {
    const token = request.cookies.get('admin_token')?.value;
    if (!token) return undefined;
    const payload = verifyToken(token);
    if (payload && typeof payload.userId === 'number') {
      return payload.userId;
    }
  } catch {
    // Ignore token decode errors for logging purposes.
  }
  return undefined;
}

function extractUserId(request: NextRequest): number | undefined {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) return undefined;
    const token = authHeader.slice(7);
    const payload = verifyToken(token);
    if (payload && typeof payload.userId === 'number') {
      return payload.userId;
    }
  } catch {
    // Ignore token decode errors for logging purposes.
  }
  return undefined;
}

export function withRequestLogging(
  handler: (request: NextRequest) => Promise<Response>,
  options: RequestLoggerOptions = {}
) {
  return async (request: NextRequest): Promise<Response> => {
    const start = Date.now();
    const requestId =
      request.headers.get('x-request-id') ||
      request.headers.get('x-correlation-id') ||
      crypto.randomUUID();

    const ipAddress =
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.headers.get('x-real-ip') ||
      'unknown';

    const adminId = extractAdminId(request);
    const userId = extractUserId(request);

    const context = {
      requestId,
      adminId,
      userId,
      ipAddress,
      path: request.nextUrl.pathname,
      method: request.method,
    };

    return runWithLogContext(context, async () => {
      const childLogger = logger.child({
        service: options.service ?? 'api',
        component: options.component,
        ...context,
      });

      try {
        const response = await handler(request);
        const duration = Date.now() - start;

        childLogger.info(`${request.method} ${request.nextUrl.pathname} ${response.status}`, {
          status: response.status,
          durationMs: duration,
        });

        return response;
      } catch (error) {
        const duration = Date.now() - start;
        const err = error instanceof Error ? error : new Error(String(error));

        childLogger.error(
          `${request.method} ${request.nextUrl.pathname} failed`,
          err,
          { durationMs: duration }
        );

        throw error;
      }
    });
  };
}
