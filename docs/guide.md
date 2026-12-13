# Guide

How to use each part of ex-search. The [README](../README.md) has the short version, [api.md](api.md) the signatures and [scoring.md](scoring.md) how a score is computed.

## One-shot search

```typescript
import { search } from 'ex-search';

interface Branch {
  id: string;
  name: string;
  address: string;
}

const branches: Branch[] = [
  { id: '001', name: 'สาขาสยามพารากอน', address: '991 ถ.พระราม 1 ปทุมวัน' },
  { id: '002', name: 'สาขาเซ็นทรัลลาดพร้าว', address: '1693 ถ.พหลโยธิน จตุจักร' },
  { id: '003', name: 'สาขาเชียงใหม่', address: '86 ถ.ช้างคลาน เมือง เชียงใหม่' },
];

const results = search(branches, 'สยาม', {
  keys: [
    { name: 'name', weight: 1.0 },
    { name: 'address', weight: 0.5 },
  ],
  threshold: 0.3,
});

// results[0] → {
//   id: '001',
//   name: 'สาขาสยามพารากอน',
//   address: '991 ถ.พระราม 1 ปทุมวัน',
//   score: 0.65,
//   exFlowPriority: 65,
//   fieldMatches: [
//     { key: 'name', weight: 1.0, matchType: 'contains', rawScore: 65, fieldScore: 65 },
//     { key: 'address', weight: 0.5, matchType: 'none', rawScore: 0, fieldScore: 0 },
//   ]
// }
```

## Reusable class API (query changes often, data stays the same)

```typescript
import { createSearch } from 'ex-search';

const searcher = createSearch<Branch>({
  keys: [
    { name: 'name', weight: 1.0 },
    { name: 'address', weight: 0.5 },
  ],
  threshold: 0.3,
  sortAlgorithm: 'radix',
});

searcher.setData(branches);

// Call search as many times as needed without re-configuring
const r1 = searcher.search('สยาม');
const r2 = searcher.search('ลาดพร้าว');
const r3 = searcher.search('สาขาสยามพารากอม'); // last letter mistyped → fuzzy tier still matches 'สาขาสยามพารากอน' (whole-value distance 1)
```

### Typos inside multi-word values — `fuzzyMode: 'word'`

By default the fuzzy tier measures the distance to the **whole** value, so a one-letter typo in one word of `"Somchai Jaidee"` is too far away to match. Opt in to word-level fuzzy matching:

```typescript
import { createSearch } from 'ex-search';

const people = createSearch<Person>({
  keys: [{ name: 'fullName', weight: 1.0 }],
  fuzzyMode: 'word',
}).setData(persons);

people.search('Somchay'); // matches 'Somchai Jaidee' (distance 1 to the word 'Somchai')
```

`ExSearch` splits each value into words once (on the first search after `setData` / `updateConfig`) and reuses the result for every keystroke, so a repeat query does no splitting. Words are kept as offsets into the value, not as strings: about 0.65 MB for 100 000 rows × 4 keys (400 000 values, about 1.6 bytes per value), against about 90 MB for one string array per value. A value that is a single word with no whitespace around it is not stored at all. Call `setData` again if you mutate items in place.

### Repeated values

When a key holds the same values again and again (a status, a city, a category), `ExSearch` scores each distinct value once per query instead of once per row. It finds such keys on the first search after `setData` / `updateConfig`, for data of at least 1 024 rows, and keeps one small id per row for them. Results are the same, and a value changed in place is still scored as what it now is. Nothing to configure; the one-shot `search()` does not do this.

Rows are the slots of the data that hold one: a `null` or `undefined` slot is not a row. A key counts as repeating when it has at most one distinct value per 16 rows. The ids are kept per slot, so when fewer than one slot in eight holds a row `ExSearch` keeps no ids at all and scores every row on its own.

### Data that is not changed in place — `immutableData`

By default every cell of a repeating key is still read and compared with the value its id stands for, which is what lets a search follow a row edited in place. If you never change, add, remove or move a row in place between `setData` calls, say so:

```typescript
const searcher = createSearch<Order>({
  keys: [
    { name: 'status', weight: 1 },
    { name: 'city', weight: 0.5 },
  ],
  immutableData: true,
}).setData(orders);
```

A repeating key is then scored from its ids alone. A row is read only when it is a hit (to build the result) or when it has a key whose values do not repeat. On 100 000 rows × 4 repeating keys a warm `fuzzyMode: 'word'` search takes 4.8 ms instead of 9.2 ms (queries with about 4,000 hits each, Node 26.13, Apple M4 Pro, `bench/results/2026-12-13-immutable-data.json`).

The cost is the promise, and breaking it gives wrong results, not only late ones:

- A cell changed in place is still scored as the value it held at the first search after `setData`, while the result object shows the row as it is now.
- A row added in place may not be found.
- A row removed in place (set to `null`, or deleted) is left out of the results.
- After rows are moved in place (`sort`, `reverse`, `splice`, `shift`), each slot is scored as the row that was there before, so a search returns rows that do not match and misses rows that do.

Call `setData` again after any change. The option changes nothing for the one-shot `search()`, for data of fewer than 1 024 rows, or for keys whose values do not repeat. The React hooks pass it through.

### Searching only some rows — `within` and `canNarrow`

Pass `within` (row indices into the data, an array or typed array) to score only those rows. Each row is scored with the same rules as a full search, so the result equals a full search filtered to those rows. Field values and getters must return the same text every time they are read, because word mode reads each field once more to build its index. `within` must be an array-like whose `length` is a number from 0 to 2³²−1; anything else throws a `TypeError`.

```typescript
const subset = searcher.search('name 123', { within: [0, 4, 17] });
```

Narrowing to the previous query's hits while the user types is **not** always exact: with fuzzy matching on, `'name 123'` can match a row `'name 12'` missed. `canNarrow(prevQuery, nextQuery)` returns `true` only when it is provably exact for the current config:

- both queries are the same after trimming and case folding (any config), or
- `fuzzyMaxDistance: 0`, the previous query is a substring of the next one (typing at the end or start), and no key weight lets a row pass `threshold` on the next query while failing it on the previous one (an exact hit on the next query is only a starts-with or contains hit on the previous one).

`searchWithRows` returns the results plus `rows`, the data index of each result (`rows[i]` belongs to `results[i]`), ready to pass back as `within`:

```typescript
let prev = '';
let prevRows: Uint32Array | undefined;

function onType(query: string) {
  const options = prevRows && searcher.canNarrow(prev, query) ? { within: prevRows } : undefined;
  const { results, rows } = searcher.searchWithRows(query, options);
  prev = query;
  prevRows = rows;
  return results;
}
```

The standalone forms are `canNarrow(prevQuery, nextQuery, config)` and `searchWithRows(data, query, config, options?)`; `searchAsyncWithRows` is the async variant.

## Async search with Web Worker (large datasets, browser only)

```typescript
import { createSearch } from 'ex-search';

const searcher = createSearch<Branch>({
  keys: [{ name: 'name', weight: 1.0 }],
  threshold: 0.3,
  useWorker: true, // scoring runs off the main thread
  sortAlgorithm: 'radix',
});

searcher.setData(branches);

// Does not block the UI thread
const results = await searcher.searchAsync('สยาม');
```

## Low-level Scorer utilities

```typescript
import { Scorer } from 'ex-search';

Scorer.levenshtein('Somchai', 'Somchay'); // 1
Scorer.exact('สยาม', 'สยาม'); // 100
Scorer.startsWith('สยามพารากอน', 'สยาม'); // 80
Scorer.contains('สาขาสยามพารากอน', 'สยาม'); // 65
Scorer.fuzzy('Chiangmai', 'Chiengmai'); // ~48.9  (dist=1, maxLen=9 → (1−1/9)×55)
```

## React hooks

Install `react` as a peer dependency (already required if you are in a React project), then import from the `ex-search/react` subpath.

### `useExSearch` — synchronous, SSR-safe

```typescript
import { useMemo, useState } from 'react';
import { useExSearch } from 'ex-search/react';

function BranchList({ branches }: { branches: Branch[] }) {
  const [query, setQuery] = useState('');

  // An inline config is fine too: config and data are compared by content (see below)
  const config = useMemo(
    () => ({
      keys: [
        { name: 'name' as const, weight: 1.0 },
        { name: 'address' as const, weight: 0.5 },
      ],
      threshold: 0.3,
    }),
    [],
  );

  const results = useExSearch(branches, query, config);

  return (
    <>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      {results.map((r) => <div key={r.id}>{r.name} — score {r.score.toFixed(2)}</div>)}
    </>
  );
}
```

`useExSearch` runs synchronously inside `useMemo`, so results are ready on the **first server render** — no loading state or layout shift.

**`config` and `data` are compared by content, so inline values are safe.** `config` is compared by its keys (`name` and `weight`) and options, and `data` by element identity (same length and every element `===`). A fresh `{ keys: [...] }` literal or an `items.filter(...)` array with equal content does not re-run the search or restart the effect, and neither hook loops. Treat both as **immutable**: mutating a config's `keys` array, or the `data` array, in place is not detected, so pass a new array (or a new config) to change them. `useMemo` around them is optional.

### `useExSearchAsync` — Worker-backed, large datasets

```typescript
import { useMemo, useState } from 'react';
import { useExSearchAsync } from 'ex-search/react';

function BranchList({ branches }: { branches: Branch[] }) {
  const [query, setQuery] = useState('');

  const config = useMemo(
    () => ({
      keys: [{ name: 'name' as const, weight: 1.0 }],
      threshold: 0.3,
      useWorker: true, // scoring runs off the main thread in browsers
    }),
    [],
  );

  const { results, loading, error } = useExSearchAsync(branches, query, config);

  return (
    <>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      {loading && <span>Searching…</span>}
      {error && <span role="alert">Search failed: {error.message}</span>}
      {results.map((r) => <div key={r.id}>{r.name}</div>)}
    </>
  );
}
```

`useExSearchAsync` uses `useEffect`, so it is **skipped during SSR** — the initial render returns `{ results: [], loading: false }`. An empty or whitespace-only query resets results immediately without triggering the `loading` state. When `Worker` is unavailable (Node.js, SSR, or when `useWorker` is `false`) the hook falls back to synchronous execution transparently.

A search that is superseded by a newer query, or whose component unmounts, is **aborted**: its Worker is terminated and nothing is reported. If the async path fails (for example a Worker runtime error) the hook retries with the synchronous search; only when that fails too does it return `results: []` together with a non-null `error`.

**Config stability note** — both hooks compare `config` by **content** (each key's name and weight, plus `threshold`, `fuzzyMaxDistance`, `caseSensitive`, `sortAlgorithm`, `useWorker`, `fuzzyMode` and `immutableData`), not by object identity. An inline config such as `useExSearch(data, query, { keys: [...] })` is therefore safe: it does not rebuild the searcher or restart the effect, and the word-mode word index survives re-renders. Wrapping the config in `useMemo` is optional.

## Piping results into ex-flow

Every `SearchResult<T>` carries `exFlowPriority = Math.round(score × 100)`. That number is a ready-made ex-flow `priority`, but ex-flow **reserves** the `exFlowPriority` field inside a node's `data` (`addEntity` throws `EXFLOW_RESERVED_FIELD` if it is present). So a result cannot be passed as `data` as-is: lift `exFlowPriority` out into the node's `priority` and keep the rest as `data`.

```typescript
import { search } from 'ex-search';
import { ExFlow } from 'ex-flow';

const results = search(branches, 'สยาม', config);

const flow = new ExFlow<Branch>({ priorityAscending: false });
for (const { exFlowPriority, score, fieldMatches, ...branch } of results) {
  flow.addEntity({ id: branch.id, data: branch, dependsOn: [], priority: exFlowPriority });
}
const plan = flow.resolveExecutionPlan();
// plan.fullSequence is ordered by score, highest first
```

`priorityAscending: false` makes higher priorities run first, which matches ranking order. This exact example is covered by `__tests__/exflow.test.ts`.

## Precision search on sorted arrays

When your data is already sorted ascending and you need an exact lookup (not
fuzzy ranking), use the precision searches. They return the index of a matching
element, or `-1`. With duplicates, any matching index may be returned. Inputs
are never sorted or mutated.

```ts
import { exponentialSearch, fibonacciSearch, interpolationSearch } from 'ex-search';

const ids = [2, 4, 8, 16, 32, 64];

exponentialSearch(ids, 16); // 3
fibonacciSearch(ids, 64); // 5
interpolationSearch(ids, 5); // -1

// Custom comparator (objects) and numeric key (interpolation)
const rows = [{ ts: 100 }, { ts: 200 }, { ts: 300 }];
exponentialSearch(rows, { ts: 200 }, (a, b) => a.ts - b.ts); // 1
interpolationSearch(rows, 300, (r) => r.ts); // 2
```

| Function              | Best for                         | Time                                 | Needs       |
| --------------------- | -------------------------------- | ------------------------------------ | ----------- |
| `exponentialSearch`   | Target near the front, huge data | O(log i)                             | comparator  |
| `fibonacciSearch`     | Comparison-only, no division     | O(log n)                             | comparator  |
| `interpolationSearch` | Uniformly distributed numbers    | O(log log n) uniform, O(log n) worst | numeric key |

`exponentialSearch` makes about twice as many comparisons as plain binary search on randomly placed targets; it only wins when the target tends to sit near the front. `interpolationSearch` falls back to plain bisection when interpolation does not converge, so skewed data cannot make it linear. Its `key` argument is optional only for `number[]`; for any other element type TypeScript requires it.

With the default comparator the array must not contain holes, `undefined` or `NaN`: the default comparator returns `0` for incomparable values, so they would be treated as matches. A `NaN` target returns `-1` under the default comparator; if you pass your own comparator (for example one that sorts `NaN` last) it is used as-is.

### Standalone import

```ts
import { exponentialSearch, fibonacciSearch, interpolationSearch } from 'ex-search/precision';
```

`ex-search/precision` has zero imports, so bundlers never pull in `exsorted` or the fuzzy engine. The root entry re-exports the same functions.
