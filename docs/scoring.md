# How scoring works

Instead of returning a flat list of items that merely contain the query, `ex-search` assigns every candidate a relevance score and ranks results from most to least relevant.

## The four-tier pipeline

Each field is evaluated in order. The first tier that fires wins; lower tiers are not evaluated.

| Tier        | Condition                                  | Raw score |
| ----------- | ------------------------------------------ | --------- |
| Exact       | Field value equals query (case-normalised) | 100       |
| Starts-with | Field value begins with query              | 80        |
| Contains    | Field value includes query as a substring  | 65        |
| Fuzzy       | Levenshtein distance ≤ `fuzzyMaxDistance`  | 0 – 55    |
| No match    | None of the above                          | 0         |

Fuzzy score formula: `(1 − distance / max(fieldLen, queryLen)) × 55`

With `fuzzyMode: 'word'` the fuzzy tier also compares the query against every whitespace-separated word of the value and keeps the best score (then `fieldLen` is that word's length). The exact, starts-with and contains tiers always use the whole value.

A distance of 0 gives 55 (identical strings that weren't caught by exact/contains), while the maximum allowed distance gives a score approaching 0.

## Field weights and final score

Raw score is multiplied by the field's `weight` (0.0–1.0) to produce a `fieldScore`. The highest `fieldScore` across all configured fields becomes the item's `score`, normalized to the 0.0–1.0 range.

```
fieldScore  = rawScore × weight
score       = max(fieldScore across all keys) / 100
```

**Example** — query `"สยาม"` against a branch record:

| Field   | Value                    | Tier     | Raw | Weight | fieldScore |
| ------- | ------------------------ | -------- | --- | ------ | ---------- |
| name    | `สาขาสยามพารากอน`        | contains | 65  | 1.0    | 65.0       |
| address | `991 ถ.พระราม 1 ปทุมวัน` | none     | 0   | 0.5    | 0.0        |

→ `score = 65.0 / 100 = 0.65`

Results with `score < threshold` are filtered out before ranking.

## Why radixSort for ranking?

After scoring, results must be sorted by `score` descending. Because scores are bounded floats in [0.0, 1.0], they can be converted to integer keys (`score × 1 000 000`) and sorted with `radixSort` in O(n) time. For 10 000 matched results this means ranking completes in microseconds. `timSort` is provided as a stable alternative when score ties must preserve insertion order.

## Field weight guide

Weights reflect how important a field is relative to your domain. There are no prescribed values — tune them based on what your users expect.

| Scenario                         | Field     | Suggested weight |
| -------------------------------- | --------- | ---------------- |
| Person name (primary identifier) | `name`    | `1.0`            |
| Username or code                 | `code`    | `0.8`            |
| Address or description           | `address` | `0.5`            |
| Tags or secondary metadata       | `tags`    | `0.3`            |

A weight of `0.0` disables scoring for that field while still including it in `fieldMatches` with a `fieldScore` of `0`.

## Performance guide

| Dataset size     | Environment    | Recommended config                              |
| ---------------- | -------------- | ----------------------------------------------- |
| < 10 000 records | Browser / Node | Default (`radix`, sync)                         |
| 10 000 – 50 000  | Browser        | `sortAlgorithm: 'radix'`, `fuzzyMaxDistance: 2` |
| > 50 000         | Browser        | `useWorker: true`, `sortAlgorithm: 'radix'`     |
| Any size         | Node.js        | Sync always sufficient; `Worker` not available  |

Reducing `fuzzyMaxDistance` from 3 to 2 cuts the number of fuzzy candidates that reach the scoring step, which is the most CPU-intensive part of the pipeline. If you only need exact and substring matching, set `fuzzyMaxDistance: 0`: the fuzzy tier is then skipped entirely and no distance is computed for any value.

The fuzzy tier first compares lengths: an edit distance is never smaller than the length difference, so any value whose length differs from the query by more than `fuzzyMaxDistance` is rejected with no distance computed. For the remaining candidates, queries of up to 32 characters use Myers' bit-parallel algorithm over JavaScript's 32-bit bitwise operations — O(n) in the value length, with the query's bitmask table built once per search rather than once per row. Longer queries use an Ukkonen-banded DP that costs O(n × `fuzzyMaxDistance`) and stops as soon as the bound is exceeded. Rows that fall below `threshold` allocate no result objects.
