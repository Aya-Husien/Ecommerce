import { QueryFailedError } from 'typeorm';
import { AppException } from '../http/app.exception.js';
import { throwIfMissingReference } from './missing-reference.js';

function databaseError(code: string): QueryFailedError {
  const driverError = Object.assign(new Error('database error'), { code });
  return new QueryFailedError('INSERT ...', [], driverError);
}

describe('throwIfMissingReference', () => {
  it('turns a foreign key violation into a 400 with the given code and message', () => {
    let thrown: unknown;
    try {
      throwIfMissingReference(
        databaseError('23503'),
        'CATEGORY_NOT_FOUND',
        'No such category',
      );
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(AppException);
    expect(thrown).toMatchObject({
      status: 400,
      code: 'CATEGORY_NOT_FOUND',
      message: 'No such category',
      details: [],
    });
  });

  it.each([
    ['another database error', databaseError('23505')],
    ['an error that is not from the database', new Error('boom')],
  ])('does nothing for %s', (_name, error) => {
    expect(() =>
      throwIfMissingReference(error, 'CATEGORY_NOT_FOUND', 'x'),
    ).not.toThrow();
  });
});
