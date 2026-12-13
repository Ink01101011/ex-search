# Upgrading from 1.x

Behaviour changes in 2.0.0:

- **Query is trimmed.** Leading and trailing whitespace is removed before matching; a blank query returns `[]`.
- **Only primitive values are searchable.** Values of type `string`, `number`, `bigint` and `boolean` are matched. Objects, arrays and `String` objects no longer match, and `null`/`undefined` rows are skipped.
- **Invalid configuration throws.** Bad `keys` or weights, or a non-finite `threshold` (`NaN`/`Infinity`), now raise `TypeError`/`RangeError` from `search()`, the `ExSearch` constructor, `updateConfig`, and `useExSearch` during render. (`useExSearchAsync` reports them through its `error` field instead.)
- **`updateConfig` ignores explicit `undefined`.** A field set to `undefined` keeps its current value; build a new `ExSearch` to reset fields to defaults.
- **`exsorted` is a required peer dependency.** Install it alongside `ex-search`. `react` and `ex-flow` stay optional.
- **ex-flow usage.** Results cannot be handed to `addEntity` as `data` unchanged; lift `exFlowPriority` into `priority` (see [Piping results into ex-flow](guide.md#piping-results-into-ex-flow)).
- **The Worker receives key texts only.** The Worker now posts just the searchable key texts rather than whole rows.

Additive APIs in 2.0.0:

- `searchAsync(query, { signal })` — cancel a pending search with an `AbortSignal`.
- `useExSearchAsync` returns an `error` field.
- `ex-search/precision` — `exponentialSearch`, `fibonacciSearch` and `interpolationSearch` on sorted arrays.
