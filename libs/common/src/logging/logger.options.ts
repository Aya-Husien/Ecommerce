import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import { REQUEST_ID_HEADER, resolveRequestId } from './request-id.js';

export interface LoggerSettings {
  service: string;
  level: string;
  pretty: boolean;
}

export const SENSITIVE_KEYS = [
  'password',
  'newPassword',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
];

// A pino path matches one exact depth, and `*` stands for exactly one level,
// so every key is listed at depth 0 (`password`), 1 (`*.password`) and 2
// (`*.*.password`).
export const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  ...SENSITIVE_KEYS.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
];

export const REDACT_OPTIONS = { paths: REDACTED_PATHS, censor: '[REDACTED]' };

// Docker, Nginx and Prometheus call the health checks every few seconds.
const HEALTH_CHECK_PATH = /^\/(?:api\/)?health(?:[/?]|$)/;

export function requestLogLevel(
  url: string | undefined,
  statusCode: number,
  error?: Error,
): 'silent' | 'info' | 'warn' | 'error' {
  if (error || statusCode >= 500) return 'error';
  if (statusCode >= 400) return 'warn';
  // A passing health check is noise; a failing one is still logged above.
  if (url !== undefined && HEALTH_CHECK_PATH.test(url)) return 'silent';
  return 'info';
}

export function buildLoggerOptions(settings: LoggerSettings): Params {
  return {
    pinoHttp: {
      level: settings.level,
      base: { service: settings.service },
      genReqId: (req: IncomingMessage, res: ServerResponse) => {
        const id = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
        res.setHeader(REQUEST_ID_HEADER, id);
        return id;
      },
      quietReqLogger: true,
      customAttributeKeys: { reqId: 'requestId' },
      serializers: {
        req: (req: { method: string; url: string }) => ({
          method: req.method,
          url: req.url,
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      customLogLevel: (req, res, error) =>
        requestLogLevel(req.url, res.statusCode, error),
      redact: REDACT_OPTIONS,
      transport: settings.pretty
        ? { target: 'pino-pretty', options: { singleLine: true } }
        : undefined,
    },
  };
}
