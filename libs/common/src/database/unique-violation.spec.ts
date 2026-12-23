import { QueryFailedError } from 'typeorm';
import { AppException } from '../http/app.exception.js';
import { throwIfDuplicate } from './unique-violation.js';

function databaseError(code: string): QueryFailedError {
  const driverError = Object.assign(new Error('database error'), { code });
  return new QueryFailedError('INSERT ...', [], driverError);
}

describe('throwIfDuplicate', () => {
  it('turns a unique violation into a 409 with the given code and message', () => {
    let thrown: unknown;
    try {
      throwIfDuplicate(databaseError('23505'), 'EMAIL_TAKEN', 'Already used');
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(AppException);
    expect(thrown).toMatchObject({
      status: 409,
      code: 'EMAIL_TAKEN',
      message: 'Already used',
      details: [],
    });
  });

  it.each([
    ['another database error', databaseError('23502')],
    ['an error that is not from the database', new Error('boom')],
  ])('does nothing for %s', (_name, error) => {
    expect(() => throwIfDuplicate(error, 'EMAIL_TAKEN', 'x')).not.toThrow();
  });
});
