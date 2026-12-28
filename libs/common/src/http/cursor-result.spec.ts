import { CursorResult } from './cursor-result.js';

describe('CursorResult', () => {
  const rows = (...ids: string[]) => ids.map((id) => ({ id }));

  it('drops the extra row and points to the last item shown', () => {
    const result = CursorResult.fromRows(rows('c', 'b', 'a'), 2);

    expect(result.items).toEqual(rows('c', 'b'));
    expect(result.meta).toEqual({ limit: 2, nextCursor: 'b' });
  });

  it.each([
    ['a full last page', rows('b', 'a')],
    ['a short last page', rows('a')],
    ['no rows', []],
  ])('has no next cursor for %s', (_name, lastRows) => {
    const result = CursorResult.fromRows(lastRows, 2);

    expect(result.items).toEqual(lastRows);
    expect(result.meta).toEqual({ limit: 2, nextCursor: null });
  });

  it('keeps the meta when the items are converted', () => {
    const result = CursorResult.fromRows(rows('b', 'a'), 1).map(({ id }) => id);

    expect(result.items).toEqual(['b']);
    expect(result.meta).toEqual({ limit: 1, nextCursor: 'b' });
  });
});
