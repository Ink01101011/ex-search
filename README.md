<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/Ink01101011/ex-search/main/docs/img/logo-light.png">
    <img src="https://raw.githubusercontent.com/Ink01101011/ex-search/main/docs/img/logo-dark.png" alt="ex-search logo: a magnifying glass holding three ranked bars, next to the name ex-search" width="320">
  </picture>
</p>

# ex-search

Ranked fuzzy search for arrays of objects in TypeScript and JavaScript.

**Your users find the right row even when they mistype, and the best match comes first.**

Each field is checked in four steps (exact, starts with, contains, fuzzy) and the first that fits gives the row its score. Fields have weights, rows under a threshold are left out, and the rest come back best first. It runs in the browser and in Node, with React hooks and an optional Web Worker.

[![npm version](https://img.shields.io/npm/v/ex-search.svg)](https://www.npmjs.com/package/ex-search)
[![npm downloads](https://img.shields.io/npm/dm/ex-search.svg)](https://www.npmjs.com/package/ex-search)
[![CI](https://github.com/Ink01101011/ex-search/actions/workflows/ci.yml/badge.svg)](https://github.com/Ink01101011/ex-search/actions/workflows/ci.yml)
[![Bundle size](https://img.shields.io/bundlephobia/minzip/ex-search)](https://bundlephobia.com/package/ex-search)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/Ink01101011/ex-search/blob/main/LICENSE)

[Quick start](#quick-start) · [Guide](https://github.com/Ink01101011/ex-search/blob/main/docs/guide.md) · [API](https://github.com/Ink01101011/ex-search/blob/main/docs/api.md) · [Release notes](https://github.com/Ink01101011/ex-search/releases) · [Issues](https://github.com/Ink01101011/ex-search/issues)

## See it work

```typescript
import { search } from 'ex-search';

const people = [
  { name: 'Khun Somchai', city: 'Phuket' },
  { name: 'Mali Srisuk', city: 'Bangkok' },
  { name: 'Somchay Dee', city: 'Chiang Mai' },
  { name: 'Somchai', city: 'Bangkok' },
  { name: 'Somchai Jaidee', city: 'Khon Kaen' },
];

const results = search(people, 'somchai', {
  keys: [
    { name: 'name', weight: 1 },
    { name: 'city', weight: 0.5 },
  ],
  fuzzyMode: 'word',
});

for (const r of results) console.log(r.score.toFixed(2), r.fieldMatches[0].matchType, r.name);
// 1.00 exact Somchai
// 0.80 startsWith Somchai Jaidee
// 0.65 contains Khun Somchai
// 0.47 fuzzy Somchay Dee        <- one letter off, still found
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/Ink01101011/ex-search/main/docs/img/how-it-works-light.png">
    <img src="https://raw.githubusercontent.com/Ink01101011/ex-search/main/docs/img/how-it-works.png" alt="How ex-search works: the query somchai is checked against each field in four steps (exact, starts with, contains, fuzzy) and the rows come back ranked: Somchai, Somchai Jaidee, Khun Somchai, then Somchay Dee through the fuzzy check that forgives typos. Mali Srisuk does not match and is left out." width="100%">
  </picture>
</p>

The diagram shows this same run: five rows go in, each field is checked in four steps, four rows come back in order of how well they match, and `Mali Srisuk` is left out. `fuzzyMode: 'word'` is what lets the one-letter typo in `Somchay Dee` match, because it compares the query with each word of a value.

## Quick start

```bash
npm install ex-search exsorted
```

```typescript
import { createSearch } from 'ex-search';

const searcher = createSearch<Person>({ keys: [{ name: 'name', weight: 1 }] }).setData(people);
searcher.search('somchai'); // call it on every keystroke
```

<details>
<summary>pnpm, yarn, and what <code>exsorted</code> is</summary>

```bash
pnpm add ex-search exsorted
yarn add ex-search exsorted
```

`exsorted` does the sorting and is a required peer dependency: the root and `ex-search/react` entries import it when they load. `react` and `ex-flow` are optional peers. None of them is bundled, and `ex-search/precision` and `ex-search/types` load without any peer installed. Node.js 18 and above; any browser with ES2020; ESM and CommonJS; TypeScript 5.0 and above.

| Peer       | Version                | Needed for                                   |
| ---------- | ---------------------- | -------------------------------------------- |
| `exsorted` | `^1.1.0`               | Always (sorting)                             |
| `react`    | `^18.2.0` or `^19.0.0` | Optional: the `ex-search/react` hooks        |
| `ex-flow`  | `^1.0.4`               | Optional: only when you pipe results into it |

</details>

<details>
<summary>React</summary>

```tsx
import { useExSearch } from 'ex-search/react';

const results = useExSearch(people, query, { keys: [{ name: 'name', weight: 1 }] });
```

`useExSearch` is synchronous and safe on the server. `useExSearchAsync` runs the scoring in a Web Worker. See [React hooks](https://github.com/Ink01101011/ex-search/blob/main/docs/guide.md#react-hooks).

</details>

<details>
<summary>Large data in the browser</summary>

Set `useWorker: true` and call `searchAsync()`: scoring runs in a Web Worker and the page stays responsive. A Content-Security-Policy must allow `worker-src blob:`. See [Async search](https://github.com/Ink01101011/ex-search/blob/main/docs/guide.md#async-search-with-web-worker-large-datasets-browser-only).

</details>

## Without / with

| Without ex-search                                                           | With ex-search                                                                                      |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `includes()` finds nothing when one letter is wrong                         | The fuzzy check still finds the row; `fuzzyMode: 'word'` finds a typo inside a multi-word value     |
| Matches come back in the order of the data, so the best one can be anywhere | Each row has a score (0 to 1 with weights up to 1) and the list is sorted by it                     |
| A hit in a note counts as much as a hit in the name                         | Each field has a weight, and `fieldMatches` says which field matched and how                        |
| Searching a large list on every keystroke freezes the page                  | Scoring can run in a Web Worker, and `within` scores only the rows the previous keystroke had found |

## What you get

- **Four checks per field:** exact, starts with, contains and fuzzy, with a score for each and a `threshold` under which a row is left out.
- **Typo tolerance you control:** `fuzzyMaxDistance` sets how many edits count as a match, and `0` turns the fuzzy check off.
- **Results that explain themselves:** every result carries `score` and, per field, the check that matched and its score.
- **Built for a search box:** create a searcher once, call `search()` on every keystroke, narrow with `within` when `canNarrow` says it is exact.
- **Repeated values are scored once:** with a reusable searcher over 1,024 rows or more, a status, city or category column costs one check per distinct value. `immutableData: true` skips reading those columns again.
- **Small and typed:** no bundled dependencies, ESM and CommonJS, full TypeScript generics with no `any` in the public API, tree-shakeable entries.

## Reference

| Import                                                        | What it is                                                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `search(data, query, config)`                                 | One-shot search                                                          |
| `createSearch(config)` / `new ExSearch(config)`               | Reusable searcher: `setData`, `search`, `searchAsync`, `updateConfig`    |
| `searchWithRows`, `canNarrow`                                 | Results with their row indices, and whether narrowing to them is exact   |
| `Scorer`                                                      | The checks on their own: `exact`, `startsWith`, `contains`, `fuzzy`, ... |
| `exponentialSearch`, `fibonacciSearch`, `interpolationSearch` | Exact lookup in an already sorted array (`ex-search/precision`)          |
| `useExSearch`, `useExSearchAsync`                             | React hooks (`ex-search/react`)                                          |

| Config             | Default   | What it does                                                        |
| ------------------ | --------- | ------------------------------------------------------------------- |
| `keys`             | required  | The fields to search and the weight of each (use 0 to 1)            |
| `threshold`        | `0.3`     | Lowest score a row may have and still be returned                   |
| `fuzzyMaxDistance` | `3`       | Edits a typo may be away; `0` turns fuzzy matching off              |
| `fuzzyMode`        | `'value'` | `'word'` also compares the query with each word of a value          |
| `caseSensitive`    | `false`   | Compare with case                                                   |
| `sortAlgorithm`    | `'radix'` | Which exsorted sort ranks the results; the order is the same        |
| `useWorker`        | `false`   | `searchAsync()` scores in a Web Worker                              |
| `immutableData`    | `false`   | Promise that rows are not changed, added, removed or moved in place |

Full signatures and types are in [docs/api.md](https://github.com/Ink01101011/ex-search/blob/main/docs/api.md).

## Privacy / network

Nothing leaves the machine. ex-search makes no network request and stores nothing. With `useWorker: true` the text of the searched fields is copied to a Web Worker in the same page, and nowhere else.

## What this is / is not

- **It is** a search over an array you already hold in memory: a list, a table, a dropdown. The benchmarks in this repository use 100 000 rows.
- **It is not** a search server or a full-text index. It has no stemming, no synonyms, no language-aware tokenising and no persistence.
- **It compares** UTF-16 code units, so it works with any script (the tests use Thai), but it does not fold accents or normalise Unicode for you.
- **It does not** rank by how often or where a word occurs. The score comes from the best check on the best field.

## Under the hood

Fuzzy distance is Myers' bit-parallel Levenshtein for queries of up to 32 characters and a banded dynamic programme beyond that. Ranking uses `radixSort` or `timSort` from [exsorted](https://www.npmjs.com/package/exsorted). In `fuzzyMode: 'word'` the words of each value are indexed once as offsets, about 1.6 bytes per value. Keys whose values repeat get a dictionary, so each distinct value is scored once per query. The main thread and the Worker run the same scoring code. [DESIGN.md](https://github.com/Ink01101011/ex-search/blob/main/DESIGN.md) has the details, and [bench/](https://github.com/Ink01101011/ex-search/tree/main/bench) the benchmarks and their results.

Every result also carries `exFlowPriority`, the score as a whole number from 0 to 100, ready to use as a node priority in [ex-flow](https://www.npmjs.com/package/ex-flow).

## Docs

| Page                                                                                       | What is in it                                                                                    |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| [Guide](https://github.com/Ink01101011/ex-search/blob/main/docs/guide.md)                  | Class API, word mode, repeated values, `within`, Web Worker, React, ex-flow, sorted-array lookup |
| [API reference](https://github.com/Ink01101011/ex-search/blob/main/docs/api.md)            | Every function, option and type, and the import paths                                            |
| [How scoring works](https://github.com/Ink01101011/ex-search/blob/main/docs/scoring.md)    | The four checks, weights, choosing weights, performance by data size                             |
| [Upgrading from 1.x](https://github.com/Ink01101011/ex-search/blob/main/docs/upgrading.md) | What changed in 2.0.0                                                                            |
| [Changelog](https://github.com/Ink01101011/ex-search/blob/main/CHANGELOG.md)               | What each version changed                                                                        |
| [DESIGN.md](https://github.com/Ink01101011/ex-search/blob/main/DESIGN.md)                  | Internals: kernel, word index, dictionaries, Worker                                              |

## Contributing

Bug reports and pull requests are welcome in [issues](https://github.com/Ink01101011/ex-search/issues). Before a pull request, run `pnpm run release:check` (lint, typecheck and tests).

## License

[MIT](https://github.com/Ink01101011/ex-search/blob/main/LICENSE)
