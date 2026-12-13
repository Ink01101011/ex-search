import type { ColumnDict } from '../src/core/kernel';
import { ExSearch, searchWithRows } from '../src/core/search';

function dictsOf<T>(engine: ExSearch<T>): Array<ColumnDict | null> | null | undefined {
  return (engine as unknown as { _dicts: Array<ColumnDict | null> | null | undefined })._dicts;
}

type Row = { a: string; b: string };
const KEYS = [
  { name: 'a' as const, weight: 1 },
  { name: 'b' as const, weight: 1 },
];

/** `length` slots of which every `step`-th holds a row: `a` repeats, `b` is distinct per row. */
function sparse(length: number, step: number, hole: 'missing' | 'null'): Row[] {
  const items: Record<number, Row | null> & { length: number } = { length };
  for (let j = 0; j < length; j++) {
    if (j % step === 0) items[j] = { a: j % (2 * step) ? 'active' : 'closed', b: `x${j}` };
    else if (hole === 'null') items[j] = null;
  }
  return items as unknown as Row[];
}

describe('column dictionaries are judged by the rows present (#30)', () => {
  for (const hole of ['missing', 'null'] as const) {
    it(`keeps no dictionary when few slots hold a row (${hole} slots), with unchanged results`, () => {
      // The repro of the issue: 2,000 rows in 100,000 slots.
      const data = sparse(100_000, 50, hole);
      const engine = new ExSearch<Row>({ keys: KEYS }).setData(data);
      const got = engine.searchWithRows('active');
      expect(got.rows).toHaveLength(1000);
      expect(got).toEqual(searchWithRows(data, 'active', { keys: KEYS }));
      expect(dictsOf(engine)).toBeNull();
    });
  }

  it('drops a key whose texts are distinct among the rows present', () => {
    // 3 of 4 slots hold a row: 6,000 rows. `a` repeats; `b` holds 450 texts.
    const length = 8000;
    const data = Array.from({ length }, (_, j) =>
      j % 4 === 3 ? null : { a: j % 3 ? 'active' : 'closed', b: `x${j % 450}` },
    ) as unknown as Row[];
    // 6,000 rows present: the cap is 6,000 >>> 4 = 375 texts, not 8,000 >>> 4 = 500.
    const engine = new ExSearch<Row>({ keys: KEYS }).setData(data);
    expect(engine.searchWithRows('x12')).toEqual(searchWithRows(data, 'x12', { keys: KEYS }));
    const dicts = dictsOf(engine)!;
    expect(dicts[0]!.texts).toHaveLength(2);
    expect(dicts[0]!.ids).toHaveLength(length); // ids stay indexed by slot
    expect(dicts[1]).toBeNull();
  });

  it('applies the minimum of 1,024 rows to the rows present', () => {
    // 1,500 slots, 1,000 rows.
    const data = Array.from({ length: 1500 }, (_, j) => (j % 3 === 2 ? null : { a: 'active', b: 'same' })) as Row[];
    const engine = new ExSearch<Row>({ keys: KEYS }).setData(data);
    expect(engine.search('active')).toHaveLength(1000);
    expect(dictsOf(engine)).toBeNull();
  });

  it('keeps dictionaries when at least one slot in eight holds a row', () => {
    const data = Array.from({ length: 16384 }, (_, j) => (j % 8 ? null : { a: 'active', b: `v${j % 100}` })) as Row[];
    const engine = new ExSearch<Row>({ keys: KEYS }).setData(data);
    expect(engine.searchWithRows('v12')).toEqual(searchWithRows(data, 'v12', { keys: KEYS }));
    expect(dictsOf(engine)![0]!.texts).toEqual(['active']);
    data[0] = null as unknown as Row; // one row fewer than one in eight
    engine.setData(data);
    expect(engine.searchWithRows('v12')).toEqual(searchWithRows(data, 'v12', { keys: KEYS }));
    expect(dictsOf(engine)).toBeNull();
  });

  it('keeps dictionaries when half of the slots hold a row', () => {
    const data = Array.from({ length: 4096 }, (_, j) => (j % 2 ? null : { a: 'active', b: `v${j % 100}` })) as Row[];
    const engine = new ExSearch<Row>({ keys: KEYS }).setData(data);
    expect(engine.searchWithRows('v12')).toEqual(searchWithRows(data, 'v12', { keys: KEYS }));
    const dicts = dictsOf(engine)!;
    expect(dicts[0]!.texts).toEqual(['active']);
    expect(dicts[1]!.texts).toHaveLength(50);
  });

  it('builds for dense data exactly what it built before', () => {
    const rows = Array.from({ length: 8192 }, (_, i) => ({ a: `v${i % 512}`, b: `v${i % 513}` }));
    const engine = new ExSearch<Row>({ keys: KEYS }).setData(rows);
    engine.search('v1');
    const dicts = dictsOf(engine)!;
    expect(dicts[0]!.texts).toHaveLength(512); // exactly 8192 / 16
    expect(dicts[0]!.ids).toBeInstanceOf(Uint16Array);
    expect(dicts[1]).toBeNull(); // one more than that
  });
});
