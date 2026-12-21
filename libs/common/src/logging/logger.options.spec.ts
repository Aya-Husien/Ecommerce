import { pino } from 'pino';
import {
  REDACT_OPTIONS,
  requestLogLevel,
  SENSITIVE_KEYS,
} from './logger.options.js';

function createCapturingLogger() {
  const lines: string[] = [];
  const logger = pino(
    { redact: REDACT_OPTIONS },
    { write: (line: string) => lines.push(line) },
  );
  return { logger, output: () => lines.join('') };
}

describe('log redaction', () => {
  const SECRET = 'hunter2';

  it.each([
    ['depth 0', { password: SECRET }],
    ['depth 1', { user: { password: SECRET } }],
    ['depth 2', { request: { body: { password: SECRET } } }],
  ])('hides a password at %s', (_depth, payload) => {
    const { logger, output } = createCapturingLogger();

    logger.info(payload, 'login attempt');

    expect(output()).not.toContain(SECRET);
    expect(output()).toContain('[REDACTED]');
  });

  it.each(SENSITIVE_KEYS)('hides "%s" at every depth', (key) => {
    const { logger, output } = createCapturingLogger();

    logger.info({ [key]: SECRET });
    logger.info({ a: { [key]: SECRET } });
    logger.info({ a: { b: { [key]: SECRET } } });

    expect(output()).not.toContain(SECRET);
  });

  it('hides the Authorization and Cookie headers', () => {
    const { logger, output } = createCapturingLogger();

    logger.info({
      req: { headers: { authorization: 'Bearer abc.def', cookie: 'sid=1' } },
    });

    expect(output()).not.toContain('abc.def');
    expect(output()).not.toContain('sid=1');
  });

  it('keeps fields that are not sensitive', () => {
    const { logger, output } = createCapturingLogger();

    logger.info({ user: { email: 'aya@example.com', password: SECRET } });

    expect(output()).toContain('aya@example.com');
  });
});

describe('requestLogLevel', () => {
  it.each([
    ['/api/v1/products', 200, 'info'],
    ['/api/v1/products', 404, 'warn'],
    ['/api/v1/orders', 500, 'error'],
    ['/api/health/live', 200, 'silent'],
    ['/api/health/ready', 200, 'silent'],
    ['/api/health/ready', 503, 'error'],
    ['/api/v1/healthy-snacks', 200, 'info'],
  ])('%s with %i is logged as %s', (url, status, level) => {
    expect(requestLogLevel(url, status)).toBe(level);
  });

  it('logs an error even when the status is 200', () => {
    expect(requestLogLevel('/api/v1/products', 200, new Error('x'))).toBe(
      'error',
    );
  });
});
