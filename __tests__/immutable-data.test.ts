import type { ColumnDict } from '../src/core/kernel';
import { ExSearch, searchWithRows } from '../src/core/search';
import { configEqual } from '../src/react/hooks/useStableConfig';
import type { SearchConfig } from '../src/types';
import { FakeWorker, installFakeWorker } from './helpers/fakeWorker';

// Deterministic PRNG so failures reproduce.
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

type Row = { id: number; status: unknown; city: string; name: string; tag?: string; n: number };

const VOCAB = ['somchai', 'Jaidee', 'siam', 'Paragon', 'บางนา', 'สยาม', 'chiang', 'mai', 'active', 'x', 'İstanbul'];
const STATUS: unknown[] = ['active', 'inactive', 'Pending', '', null, 7, true];
const N = 4000;

/** Rows whose `status`, `city`, `tag` and `n` repeat; `name` repeats only when `distinctName` is false. */
function makeRows(seed: number, distinctName = true): Row[] {
  const rand = rng(seed);
  const pick = <V>(a: V[]): V => a[Math.floor(rand() * a.length)];
  return Array.from({ length: N }, (_, i) =>
    i % 997 === 5
      ? (null as unknown as Row)
      : {
          id: i,
          status: pick(STATUS),
          city: `${pick(VOCAB)} ${pick(VOCAB)}`,
          name: distinctName ? `${pick(VOCAB)} ${i}` : `${pick(VOCAB)} ${i % 20}`,
          tag: i % 3 ? pick(VOCAB) : undefined,
          n: i % 50,
        },
  );
}

const KEYS: SearchConfig<Row>['keys'] = [
  { name: 'status', weight: 1 },
  { name: 'city', weight: 0.85 },
  { name: 'name', weight: 0.7 },
  { name: 'tag', weight: 0.55 },
  { name: 'n', weight: 0.4 },
];
const QUERIES = ['siam', 'sian', 'activ', 'สยาม', 'สยา', 'chiang mai', 'jaidee 12', '7', 'x', 'istanbul', 'paragom'];

function dictsOf<T>(engine: ExSearch<T>): Array<ColumnDict | null> | null | undefined {
  return (engine as unknown as { _dicts: Array<ColumnDict | null> | null | undefined })._dicts;
}

/** `data` behind a Proxy that counts how often each row is read by index. */
function counted<T>(data: T[]): { view: T[]; reads: Map<number, number> } {
  const reads = new Map<number, number>();
  const view = new Proxy(data, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) reads.set(+prop, (reads.get(+prop) ?? 0) + 1);
      return Reflect.get(target, prop, receiver);
    },
  });
  return { view, reads };
}

describe('immutableData (#29)', () => {
  for (const fuzzyMode of ['value', 'word'] as const) {
    for (const distinctName of [true, false]) {
      it(`gives the results of the option off (${fuzzyMode}, ${distinctName ? 'one key' : 'no key'} without a dictionary)`, () => {
        for (const caseSensitive of [false, true]) {
          for (const fuzzyMaxDistance of [0, 3]) {
            const config = { keys: KEYS, fuzzyMode, caseSensitive, fuzzyMaxDistance, threshold: 0.25 };
            const data = makeRows(7, distinctName);
            const off = new ExSearch<Row>(config).setData(data);
            const on = new ExSearch<Row>({ ...config, immutableData: true }).setData(data);
            let hits = 0;
            for (const query of QUERIES) {
              const want = off.searchWithRows(query);
              expect(on.searchWithRows(query)).toEqual(want);
              expect(want).toEqual(searchWithRows(data, query, config));
              hits += want.rows.length;
            }
            expect(hits).toBeGreaterThan(1000);
            expect(dictsOf(on)!.filter((d) => d !== null)).toHaveLength(distinctName ? 4 : 5);
          }
        }
      });
    }
  }

  it('gives the results of the option off for a narrowed call', () => {
    const config = { keys: KEYS, fuzzyMode: 'word' as const, threshold: 0.25 };
    const data = makeRows(11, false);
    const on = new ExSearch<Row>({ ...config, immutableData: true }).setData(data);
    for (const query of ['sian', 'chiang mai', 'สยา']) {
      for (const within of [[5, 17, 2000, 2999], Uint32Array.from({ length: 700 }, (_, j) => 1400 + j)]) {
        expect(on.searchWithRows(query, { within })).toEqual(searchWithRows(data, query, config, { within }));
      }
    }
  });

  it('scores no missing row, also when every key has a dictionary', () => {
    const data = Array.from({ length: 2000 }, (_, i) => (i % 100 === 3 ? null : { s: 'alpha' })) as Array<{
      s: string;
    }>;
    const keys = [{ name: 's' as const, weight: 1 }];
    const engine = new ExSearch<{ s: string }>({ keys, immutableData: true }).setData(data);
    const got = engine.searchWithRows('alpha');
    expect(got.rows).toHaveLength(1980);
    expect(got).toEqual(searchWithRows(data, 'alpha', { keys }));
  });

  it('reads only the hit rows when every key has a dictionary', () => {
    const data = makeRows(5, false);
    for (const fuzzyMode of ['value', 'word'] as const) {
      const c = counted(data);
      const engine = new ExSearch<Row>({ keys: KEYS, fuzzyMode, immutableData: true }).setData(c.view);
      engine.search('siam'); // builds the dictionaries (and the word index)
      c.reads.clear();
      const { results, rows } = engine.searchWithRows('activ');
      expect(results.length).toBeGreaterThan(0);
      expect(results.length).toBeLessThan(N / 2);
      expect([...c.reads.keys()].sort((a, b) => a - b)).toEqual([...rows].sort((a, b) => a - b));
      expect([...c.reads.values()].every((n) => n === 1)).toBe(true);
      // The result is built from the row itself.
      expect(results[0].id).toBe(data[rows[0]].id);
    }
  });

  it('reads each row once when a key has no dictionary', () => {
    const c = counted(makeRows(5, true));
    const engine = new ExSearch<Row>({ keys: KEYS, immutableData: true }).setData(c.view);
    engine.search('siam');
    c.reads.clear();
    expect(engine.search('activ').length).toBeGreaterThan(0);
    // The first key has a dictionary, so a missing row is known from its id and not read either.
    const present = Array.from({ length: N }, (_, i) => i).filter((i) => i % 997 !== 5);
    expect([...c.reads.keys()].sort((a, b) => a - b)).toEqual(present);
    expect([...c.reads.values()].every((n) => n === 1)).toBe(true);
  });

  it('reads no field of a key with a dictionary while scoring', () => {
    const fieldReads = new Map<string, number>();
    const data = makeRows(5, true).map((row) =>
      row == null
        ? row
        : new Proxy(row, {
            get(target, prop, receiver) {
              if (typeof prop === 'string') fieldReads.set(prop, (fieldReads.get(prop) ?? 0) + 1);
              return Reflect.get(target, prop, receiver);
            },
          }),
    );
    const engine = new ExSearch<Row>({ keys: KEYS, immutableData: true, threshold: 2 }).setData(data);
    engine.search('siam');
    fieldReads.clear();
    expect(engine.search('activ')).toHaveLength(0); // threshold 2: no hit, so no result is built
    expect([...fieldReads.keys()]).toEqual(['name']);
  });

  it('keeps scoring a cell changed in place as the text it held at setData (the documented trade)', () => {
    const data = makeRows(21, false);
    const config = { keys: KEYS, threshold: 0.25 };
    const on = new ExSearch<Row>({ ...config, immutableData: true }).setData(data);
    const before = on.searchWithRows('siam');
    for (let i = 0; i < N; i += 7) if (data[i] != null) data[i].city = 'totally new text';
    data.push({ id: N, status: 'siam', city: 'siam', name: 'siam', tag: 'siam', n: 1 });
    // Same rows as before the change; the new text and the added row are not seen.
    expect(on.searchWithRows('siam').rows).toEqual(before.rows);
    expect(on.search('totally new')).toHaveLength(0);
    for (const r of on.search('siam')) for (const m of r.fieldMatches) expect(m.matchType).toBeDefined();
    // setData picks the changes up.
    on.setData(data);
    expect(on.searchWithRows('totally new')).toEqual(searchWithRows(data, 'totally new', config));
    expect(on.searchWithRows('siam')).toEqual(searchWithRows(data, 'siam', config));
  });

  it('follows a key without a dictionary even when the option is on', () => {
    const data = makeRows(23, true);
    const on = new ExSearch<Row>({ keys: KEYS, immutableData: true }).setData(data);
    on.search('siam');
    data[0].name = 'zzzunique';
    expect(on.search('zzzunique').map((r) => r.id)).toEqual([0]);
  });

  it('is off by default, is rebuilt by updateConfig and has no effect on the one-shot search', () => {
    const data = makeRows(3, false);
    const engine = new ExSearch<Row>({ keys: KEYS }).setData(data);
    engine.search('siam');
    expect(dictsOf(engine)!.every((d) => d!.fixed === false)).toBe(true);
    engine.updateConfig({ immutableData: true });
    expect(dictsOf(engine)).toBeUndefined();
    engine.search('siam');
    expect(dictsOf(engine)!.every((d) => d!.fixed === true)).toBe(true);
    const config = { keys: KEYS, immutableData: true };
    expect(searchWithRows(data, 'siam', config)).toEqual(searchWithRows(data, 'siam', { keys: KEYS }));
  });

  it('is part of the config the React hooks compare', () => {
    const keys = [{ name: 'a' as const, weight: 1 }];
    expect(configEqual<{ a: string }>({ keys, immutableData: true }, { keys, immutableData: true })).toBe(true);
    expect(configEqual<{ a: string }>({ keys, immutableData: true }, { keys })).toBe(false);
  });

  describe('through a Worker', () => {
    let restore: () => void;
    beforeAll(() => {
      restore = installFakeWorker();
    });
    afterAll(() => restore());
    beforeEach(() => FakeWorker.reset());

    for (const distinctName of [true, false]) {
      it(`matches the synchronous results (${distinctName ? 'one key' : 'no key'} without a dictionary)`, async () => {
        for (const fuzzyMode of ['value', 'word'] as const) {
          const config = { keys: KEYS, fuzzyMode, threshold: 0.25 };
          const data = makeRows(31, distinctName);
          const engine = new ExSearch<Row>({ ...config, useWorker: true, immutableData: true }).setData(data);
          let hits = 0;
          for (const query of ['siam', 'chiang mai', 'สยา', '7']) {
            const got = await engine.searchAsyncWithRows(query);
            expect(got).toEqual(searchWithRows(data, query, config));
            hits += got.rows.length;
          }
          const within = [2999, 0, 9, 18, 5, 1500, 9, 1002];
          expect(await engine.searchAsyncWithRows('siam', { within })).toEqual(
            searchWithRows(data, 'siam', config, { within }),
          );
          expect(hits).toBeGreaterThan(1000);
        }
        expect(FakeWorker.all).toHaveLength(10);
      });
    }

    it('reads only the hit rows when every key has a dictionary', async () => {
      const c = counted(makeRows(5, false));
      const engine = new ExSearch<Row>({ keys: KEYS, useWorker: true, immutableData: true }).setData(c.view);
      await engine.searchAsync('siam');
      c.reads.clear();
      const { results, rows } = await engine.searchAsyncWithRows('activ');
      expect(results.length).toBeGreaterThan(0);
      expect([...c.reads.keys()].sort((a, b) => a - b)).toEqual([...rows].sort((a, b) => a - b));
      expect([...c.reads.values()].every((n) => n === 1)).toBe(true);
    });
  });
});
