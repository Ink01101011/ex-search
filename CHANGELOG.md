# Changelog

What each version changed. The same text is on the [releases page](https://github.com/Ink01101011/ex-search/releases).

## 2.3.0

<picture>
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/Ink01101011/ex-search/2.3.0/docs/img/immutable-data-light.png">
  <img src="https://raw.githubusercontent.com/Ink01101011/ex-search/2.3.0/docs/img/immutable-data.png" alt="Bar chart: a warm fuzzyMode 'word' search over 100,000 rows × 4 keys of repeating values takes 9.2 ms by default and 4.8 ms with immutableData: true. By default a row changed in place is seen at once; with the option, results are wrong after a change in place until the next setData." width="100%">
</picture>

**Searching a list that does not change between loads is about twice as fast once you say so, and a list with many empty slots no longer pays for them.**

### In plain words

- **A list that stays put is searched faster.** Tell ex-search that rows are not edited in place and a search over 100,000 rows takes 4.8 ms instead of 9.2 ms (word mode, 4 columns of repeating values, Node 26.13 on an Apple M4 Pro).
- **A mostly empty list no longer pays for its empty slots.** A list in which fewer than one slot in eight holds a row keeps no bookkeeping for the empty ones.

### The cost

- The faster mode is opt-in and is a promise: after you edit, add, remove or reorder rows in place, searches give wrong results (rows that do not match, and matching rows left out) until you load the list again with `setData`. Left off, nothing changes.

### For developers

#### Upgrade notes

- No breaking changes. Results of existing calls are unchanged.
- Data in which fewer than one slot in eight holds a row (an array-like with holes, or an array that is mostly `null`) no longer gets column dictionaries and is scored row by row, as in 2.1.x.
- A key is judged as repeating against the rows present, not `data.length`. Data with no `null` rows builds exactly the dictionaries 2.2.0 built. Data with `null` rows can lose the dictionary of a key that sat just under the limit of one distinct text per 16 rows, and searching that key is then slower (measured in the release gate, not in a repo file: 1% `null` rows and a key of 6,211 texts in 100,000 slots, word mode, about 10 ms → about 21 ms).

#### New

- **`immutableData: true`** (`SearchConfig`, default `false`) (#29). A promise that no row is changed, added, removed or moved in place between `setData` calls. A key with a column dictionary is then scored from its ids alone: no cell of such a key is read, and a row is read only when it is a hit or has a key without a dictionary. The Worker path sends the ids as they are instead of reading every cell. If the promise is broken, results are wrong until the next `setData`: a changed cell is scored as the text it held, a row added in place may not be found, a row removed in place is left out, and after rows are moved in place (`sort`, `splice`, `reverse`) a search can return other rows than the ones that match. No effect on the one-shot `search()` or below 1,024 rows. The React hooks compare it as part of the config.

#### Performance

- **Column dictionaries are sized and detected by the rows present** (#30). `null` / `undefined` slots no longer count towards the limit of one distinct text per 16 rows or towards the 1,024-row minimum, and there are no dictionaries when fewer than one slot in eight holds a row. The repro of the issue (2,000 rows in 100,000 slots, figures from the issue) kept 300,000 bytes of ids for its two keys and a 2,000-text dictionary for the key of distinct texts; it now keeps none.

#### Measured and not measured

| Claim                                                                                                     | Data file                                      | Setup                                                                                                                               |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Warm `fuzzyMode: 'word'` search, queries with about 4,000 hits each: 9.2 ms → 4.8 ms with `immutableData` | `bench/results/2026-12-13-immutable-data.json` | 100,000 rows × 4 keys of 2–3 words, about 3,200 distinct texts per key, Node 26.13, Apple M4 Pro, median of 5 processes, 2026-12-13 |
| Same, queries with about 15,000 hits: 11.8 ms → 6.4 ms                                                    | same file                                      | same                                                                                                                                |
| `fuzzyMode: 'value'`: 6.9 ms → 2.9 ms (no hits), 10.4 ms → 4.8 ms (about 9,000 hits)                      | same file                                      | same                                                                                                                                |

Not measured: the Worker path in a browser, data where only some keys have a dictionary, and the memory saved by #30 beyond the repro above. Run `pnpm exec tsx bench/immutable-data.bench.ts` to measure on your machine.

#### Internal

- Every sort in the library now goes through [exsorted](https://www.npmjs.com/package/exsorted): the row indices of an unordered `within` are sorted with `countingSort` (a large subset) or `introSort` (a small one) instead of `TypedArray.prototype.sort`, and results whose scores differ by less than 1e-6 are put in order with `timSort` instead of `Array.prototype.sort`. Results are unchanged.
- New README with a logo and a "how it works" diagram; the long sections moved to `docs/` (guide, API reference, scoring, upgrading) and the per-version notes to `CHANGELOG.md`. `docs/img/build_images.py` draws the logo and the diagram; the chart above is built from `docs/img/immutable-data.chart.json`.

Issues #29 and #30.

## 2.2.0

No API changes; results are unchanged. Numbers are for 100 000 rows × 4 keys, warm.

- **Repeated values are scored once** — a key whose values repeat (a status, a city, a category) is scored once per distinct value and query instead of once per row: about 9 ms instead of about 57 ms in `fuzzyMode: 'word'` on keys of 2–3 words, about 6 ms instead of about 12 ms in `'value'`. Such a key takes no word index, so the index memory for that data goes from about 1.5 MB to about 1.0 MB. See [Repeated values](docs/guide.md#repeated-values).
- **Faster fuzzy matching** — the bit-parallel distance no longer looks characters up in a `Map`: a warm `fuzzyMode: 'word'` search over keys of distinct values takes about 25 ms instead of about 50 ms, and `Scorer.levenshtein` about 50 ns instead of about 210 ns per call.
- **One read per row** — a search reads `data[row]` once per row instead of once per key, and builds each result from that same object. Data behind a `Proxy` or getters is about 2.7 times faster with 4 keys. The first search after `setData` / `updateConfig` reads each row once more to find the repeated values.

## 2.1.1

- **Smaller word index** — the `fuzzyMode: 'word'` index takes about 1.6 bytes per value instead of about 7 (0.65 MB instead of 2.8 MB at 100 000 rows × 4 keys), nothing for values that are a single word, and building it no longer allocates a large temporary buffer. Results are unchanged.

## 2.1.0

All additive; results of existing calls are unchanged.

- **Compact word index** — `fuzzyMode: 'word'` keeps word offsets instead of a string array per value (about 2.8 MB instead of about 90 MB at 100 000 rows × 4 keys). A repeat query does no splitting.
- **`within`** — `search(query, { within })`, `searchAsync(query, { within })` and `search(data, query, config, { within })` score only the given row indices.
- **`canNarrow(prevQuery, nextQuery)`** — tells when narrowing to the previous hits is provably exact.
- **`searchWithRows` / `searchAsyncWithRows`** — the results plus the data index of each one, ready to pass back as `within`.

The same APIs ship on the 1.x line in 1.2.1, and the smaller word index in 1.2.2.

## 2.0.0

See [Upgrading from 1.x](docs/upgrading.md).
