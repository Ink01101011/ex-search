# API reference

## `search<T>(data, query, config)`

One-shot search over an array. Scores every item, filters by `threshold`, and returns results sorted by score descending.

```typescript
function search<T>(data: T[], query: string, config: SearchConfig<T>, options?: SearchWithinOptions): SearchResult<T>[];
```

Returns an empty array when `query` is an empty string or whitespace only. `options.within` limits scoring to those row indices (see [Searching only some rows](guide.md#searching-only-some-rows--within-and-cannarrow)).

---

## `searchWithRows<T>(data, query, config, options?)`

`search()` plus the data index of each result: `rows[i]` is the index in `data` of `results[i]`.

```typescript
function searchWithRows<T>(
  data: T[],
  query: string,
  config: SearchConfig<T>,
  options?: SearchWithinOptions,
): SearchWithRows<T>; // { results: SearchResult<T>[]; rows: Uint32Array }
```

---

## `canNarrow<T>(prevQuery, nextQuery, config)`

`true` only when `search(nextQuery, { within: <row indices of the prevQuery hits> })` provably equals a full search for `nextQuery` under `config`. Always `false` with fuzzy matching on (unless the two queries normalise to the same string) and for a blank query.

```typescript
function canNarrow<T>(prevQuery: string, nextQuery: string, config: SearchConfig<T>): boolean;
```

---

## `createSearch<T>(config)`

Factory that returns a pre-configured `ExSearch` instance.

```typescript
function createSearch<T>(config: SearchConfig<T>): ExSearch<T>;
```

---

## `class ExSearch<T>`

Reusable searcher. Create once, call `search()` or `searchAsync()` as many times as needed.

```typescript
class ExSearch<T> {
  constructor(config: SearchConfig<T>);

  setData(data: T[]): this;
  updateConfig(config: Partial<SearchConfig<T>>): this;

  search(query: string, options?: SearchWithinOptions): SearchResult<T>[];
  searchAsync(query: string, options?: SearchOptions): Promise<SearchResult<T>[]>;
  searchWithRows(query: string, options?: SearchWithinOptions): SearchWithRows<T>;
  searchAsyncWithRows(query: string, options?: SearchOptions): Promise<SearchWithRows<T>>;
  canNarrow(prevQuery: string, nextQuery: string): boolean;
}
```

**`setData(data)`** — Replace the dataset. Returns `this` for chaining.

**`updateConfig(partial)`** — Merge a partial config update. All fields are optional; unspecified fields keep their previous value. Returns `this` for chaining.

**`search(query, options?)`** — Synchronous. Suitable for datasets up to ~50 000 records in browser environments or any size in Node.js. `options.within` scores only those row indices; indices that are not an integer row of the data are ignored and duplicates count once.

**`searchWithRows(query, options?)`** / **`searchAsyncWithRows(query, options?)`** — Same results as `search()` / `searchAsync()`, plus `rows`: the data index of each result, in result order. Pass `rows` back as `within`.

**`canNarrow(prevQuery, nextQuery)`** — `canNarrow` for this instance's current config.

**`searchAsync(query, options?)`** — When `useWorker: true` and the environment supports `Worker`, scoring runs in a dedicated Worker thread. Falls back to synchronous execution otherwise (Node.js, SSR, or when the Worker cannot be started or fed). Only the extracted key texts are posted to the Worker, never the rows, so rows holding functions, symbols or getters give exactly the results `search()` gives; ranking and result objects are built on the calling thread. `options.within` works as in `search()` (only those rows' texts are posted). Pass `{ signal }` (an `AbortSignal`) to cancel: the Worker is terminated and the promise rejects with an `AbortError`.

```typescript
const controller = new AbortController();
const pending = searcher.searchAsync('สยาม', { signal: controller.signal });
controller.abort(); // with a Worker running, pending rejects with an AbortError (name === 'AbortError')
```

**Deployment notes** — the Worker is created from a `blob:` URL. A Content-Security-Policy must allow it with `worker-src blob:` (or `child-src blob:`), and pages that enforce Trusted Types block blob Workers. If the block makes `new Worker(...)` throw synchronously, `searchAsync` falls back to the synchronous path. If the browser instead reports the block later through an asynchronous Worker `error` event, `searchAsync` **rejects**; `useExSearchAsync` catches that rejection and falls back to the synchronous search itself. Behaviour differs between browsers, so if you call `searchAsync` directly under a restrictive CSP, handle the rejection (or allow `blob:` workers). Deno needs module Workers, which this release does not enable (unverified).

---

## `useExSearch<T>(data, query, config)` · `ex-search/react`

Synchronous search hook. Wraps the search in `useMemo`; re-runs when `data`, `query` or `config` change in content (see below).

```typescript
function useExSearch<T>(data: T[], query: string, config: SearchConfig<T>): SearchResult<T>[];
```

SSR-safe — executes during server rendering. Returns `[]` for blank queries.

---

## `useExSearchAsync<T>(data, query, config)` · `ex-search/react`

Async search hook. Delegates to a Web Worker when `config.useWorker` is `true` and `Worker` is available; falls back to synchronous otherwise.

```typescript
function useExSearchAsync<T>(
  data: T[],
  query: string,
  config: SearchConfig<T>,
): { results: SearchResult<T>[]; loading: boolean; error: Error | null };
```

SSR-safe — `useEffect` is skipped on the server; initial state is `{ results: [], loading: false }`. Blank queries skip the loading state entirely. `error` is `null` unless both the Worker path and the synchronous fallback failed.

---

## `Scorer`

Low-level utilities exposed for custom pipelines.

```typescript
const Scorer: {
  exact(a: string, b: string, caseSensitive?: boolean): number;
  startsWith(text: string, query: string, caseSensitive?: boolean): number;
  contains(text: string, query: string, caseSensitive?: boolean): number;
  fuzzy(a: string, b: string, fuzzyMaxDistance?: number, caseSensitive?: boolean): number;
  levenshtein(a: string, b: string): number;
};
```

All string comparisons are **case-insensitive by default**. Pass `true` as the `caseSensitive` argument to opt in to case-sensitive matching.

`levenshtein` returns the exact edit distance (integer) for strings of any length. The `fuzzy` method converts this to a score in the range 0–55 and returns 0 when the distance exceeds `fuzzyMaxDistance`. Above 32 characters `levenshtein` is a full O(n·m) dynamic programme, so keep it for short strings (the search pipeline itself uses the bounded, banded variant).

---

## `SearchConfig<T>`

```typescript
interface SearchConfig<T> {
  keys: SearchKey<T>[];
  threshold?: number; // default: 0.3
  fuzzyMaxDistance?: number; // default: 3
  caseSensitive?: boolean; // default: false
  sortAlgorithm?: 'radix' | 'tim'; // default: 'radix'
  useWorker?: boolean; // default: false
  fuzzyMode?: 'value' | 'word'; // default: 'value'
  immutableData?: boolean; // default: false
}

interface SearchKey<T> {
  name: keyof T;
  weight: number; // 0.0 – 1.0
}
```

**`keys`** — Fields to search and their importance. A field with `weight: 1.0` contributes its full raw score; `weight: 0.5` halves it.

**`threshold`** — Minimum normalized score (0.0–1.0) to include a result. A value of `0.3` means only results with `score ≥ 0.30` are returned.

**`fuzzyMaxDistance`** — Maximum Levenshtein edit distance treated as a match. Distance 1 catches single-character typos; distance 3 allows three substitutions, insertions, or deletions. Larger values widen fuzzy recall but slow scoring when data is large. `0` disables the fuzzy tier: no distance is ever computed.

**`fuzzyMode`** — `'value'` (default) compares the query with the whole field value. `'word'` additionally compares it with each whitespace-separated word of the value and keeps the best match, so a typo in one word of a multi-word value still matches.

**`caseSensitive`** — Applies to all four match tiers simultaneously.

**`sortAlgorithm`** — `'radix'` is faster for large result sets (O(n)); `'tim'` is O(n log n). Both keep the order of the data among results of the same score.

**`useWorker`** — When `true`, `searchAsync()` delegates the entire scoring pipeline to a Web Worker. Has no effect in Node.js or when `Worker` is unavailable.

**`immutableData`** — A promise that no row is changed, added, removed or moved in place between `setData` calls. `ExSearch` then scores a key of repeating values from the ids it kept, without reading that key's cells again. If the promise is broken, results are wrong until the next `setData`: a changed cell is scored as the text it held, a row added in place may not be found, a row removed in place is left out, and after rows are moved in place (`sort`, `splice`, `reverse`) a search can return other rows than the ones that match. See [Data that is not changed in place](guide.md#data-that-is-not-changed-in-place--immutabledata).

---

## `SearchResult<T>`

```typescript
type SearchResult<T> = Omit<T, 'exFlowPriority'> & {
  score: number; // 0.0 – 1.0, normalized
  exFlowPriority: number; // Math.round(score × 100)
  fieldMatches: FieldMatch[];
};

interface FieldMatch {
  key: string;
  weight: number;
  matchType: 'exact' | 'startsWith' | 'contains' | 'fuzzy' | 'none';
  rawScore: number; // 0 – 100, before weight
  fieldScore: number; // rawScore × weight
}
```

`fieldMatches` contains one entry per configured `key`, in the same order as `config.keys`. Use it to display highlighted match explanations in your UI or for debugging why an item ranked where it did.

## Import paths

### Root import (recommended)

```typescript
import { search, createSearch, ExSearch, Scorer } from 'ex-search';
```

### React hooks

```typescript
import { useExSearch, useExSearchAsync } from 'ex-search/react';
```

The `ex-search/react` subpath is tree-shakeable from the core bundle. It requires `react` as a peer dependency and is safe to use in both CSR and SSR environments (Next.js App Router, Remix, etc.).

### Types-only import

```typescript
import type {
  SearchConfig,
  SearchOptions,
  SearchResult,
  FieldMatch,
  MatchType,
  SortAlgorithm,
  FuzzyMode,
} from 'ex-search/types';
```

Use `ex-search/types` when you only need type annotations — for example, in a React component that receives `SearchResult<T>` as a prop without calling the search functions itself.

## Types reference

| Type                  | Description                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------ |
| `SearchConfig<T>`     | Configuration passed to `search()`, `createSearch()`, or `ExSearch` constructor            |
| `SearchKey<T>`        | A single `{ name: keyof T, weight: number }` entry inside `SearchConfig.keys`              |
| `SearchResult<T>`     | An item from the input array enriched with `score`, `exFlowPriority`, and `fieldMatches`   |
| `FieldMatch`          | Per-field scoring breakdown inside `SearchResult.fieldMatches`                             |
| `MatchType`           | `'exact' \| 'startsWith' \| 'contains' \| 'fuzzy' \| 'none'`                               |
| `SortAlgorithm`       | `'radix' \| 'tim'`                                                                         |
| `FuzzyMode`           | `'value' \| 'word'`: what the fuzzy tier compares the query against                        |
| `SearchWithinOptions` | `{ within?: ArrayLike<number> }`: per-call options for `search`                            |
| `SearchWithRows<T>`   | `{ results: SearchResult<T>[]; rows: Uint32Array }`: results plus their data indices       |
| `SearchOptions`       | `{ signal?: AbortSignal; within?: ArrayLike<number> }`: per-call options for `searchAsync` |
| `Comparator<T>`       | `(a: T, b: T) => number`: three-way comparator for the precision searches                  |
| `ScorerAPI`           | Shape of the exported `Scorer` object                                                      |
