import { resolveRequestId } from './request-id.js';

describe('resolveRequestId', () => {
  it('keeps a safe incoming id', () => {
    expect(resolveRequestId('abc-123_XYZ')).toBe('abc-123_XYZ');
  });

  it('generates a new id when none is sent', () => {
    expect(resolveRequestId(undefined)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rejects an id that could inject fake log lines', () => {
    const id = resolveRequestId('abc\n{"level":"error"}');

    expect(id).not.toContain('\n');
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rejects an id that is too long', () => {
    expect(resolveRequestId('a'.repeat(200))).toHaveLength(36);
  });
});
