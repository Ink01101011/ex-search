// ---------------------------------------------------------------------------
// Match
// ---------------------------------------------------------------------------

export type MatchType = 'exact' | 'startsWith' | 'contains' | 'fuzzy' | 'none';

export interface FieldMatch {
  /** Field name that was evaluated */
  key: string;
  /** Weight assigned to this field (0.0 – 1.0) */
  weight: number;
  /** Best match strategy that fired for this field */
  matchType: MatchType;
  /** Raw score before weight is applied (0 – 100) */
  rawScore: number;
  /** Final score after weight is applied: rawScore × weight (0 – 100) */
  fieldScore: number;
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface SearchKey<T> {
  /** Property of T to search against */
  name: keyof T;
  /**
   * Importance multiplier (0.0 – 1.0).
   * Typically 1.0 for primary identifiers (e.g. name),
   * 0.5 for secondary fields (e.g. address).
   */
  weight: number;
}

export type SortAlgorithm = 'radix' | 'tim';

export type FuzzyMode = 'value' | 'word';

export interface SearchConfig<T> {
  /** Fields to search and their weights */
  keys: SearchKey<T>[];

  /**
   * Minimum normalized score (0.0 – 1.0) required to include a result.
   * Results whose best field score / 100 < threshold are discarded.
   * @default 0.3
   */
  threshold?: number;

  /**
   * Maximum Levenshtein distance considered a valid fuzzy match.
   * Larger values allow more typos but slow down matching.
   * `0` disables the fuzzy tier (no distance is ever computed).
   * @default 3
   */
  fuzzyMaxDistance?: number;

  /**
   * What the fuzzy tier compares the query against.
   * 'value' — the whole field value (one typo in "Somchay" never matches
   *           "Somchai Jaidee": the distance covers the whole value).
   * 'word'  — the whole value **and** each whitespace-separated word of it;
   *           the best one wins, so "Somchay" matches "Somchai Jaidee".
   *           Exact / startsWith / contains still use the whole value.
   *           `ExSearch` splits each value into words once per `setData` /
   *           `updateConfig` and keeps only compact word offsets.
   * @default 'value'
   */
  fuzzyMode?: FuzzyMode;

  /**
   * When true, string comparisons are case-sensitive.
   * @default false
   */
  caseSensitive?: boolean;

  /**
   * Algorithm used to rank results by score.
   * 'radix'  — O(n) for integer keys; best for large result sets
   * 'tim'    — O(n log n) stable; best when scores have many ties
   * @default 'radix'
   */
  sortAlgorithm?: SortAlgorithm;

  /**
   * Run the search pipeline inside a Web Worker to avoid blocking the UI.
   * Only available in browser environments.
   * @default false
   */
  useWorker?: boolean;

  /**
   * A promise that no row is changed, added, removed or moved in place
   * between `setData` calls. `ExSearch` then scores a key of repeating values from
   * the ids it kept at the first search, without reading that key's cells
   * again: a row is read only when it is a hit or has a key whose values do
   * not repeat. If the promise is broken, results are wrong until the next
   * `setData`: a changed cell of such a key is scored as the text it held, a
   * row added in place may not be found, a row removed in place is left out,
   * and after rows are moved in place (`sort`, `splice`) a search can return
   * rows that do not match. Has no effect on the one-shot `search()`
   * or on data of fewer than 1 024 rows.
   * @default false
   */
  immutableData?: boolean;
}

/** Per-call options for synchronous search. */
export interface SearchWithinOptions {
  /**
   * Score only these row indices of the data (array or typed array). Each
   * listed row is scored with exactly the same rules as a full search, so the
   * result equals a full search filtered to these rows. Indices that are not
   * an integer row of the data are ignored; duplicates count once.
   *
   * Narrowing to the previous query's hits is exact only in some cases: check
   * with `canNarrow(prevQuery, nextQuery)` first.
   */
  within?: ArrayLike<number>;
}

/** Per-call options for asynchronous search. */
export interface SearchOptions extends SearchWithinOptions {
  /**
   * Cancels the search. When it aborts, any Worker is terminated and the
   * returned Promise rejects with an `AbortError`.
   */
  signal?: AbortSignal;
}

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------

/**
 * A single search result.
 * Mirrors the shape of ExFlowResultItem; exFlowPriority = Math.round(score * 100).
 * ex-flow reserves `exFlowPriority` in node data, so results are not passed to
 * `addEntity` as-is: lift `exFlowPriority` out into the node's `priority` and
 * keep the rest as `data` (see "Piping results into ex-flow" in docs/guide.md).
 *
 * We use a type alias (not interface extends) to avoid propagating ex-flow's
 * `ExFlowSafeData` constraint onto every generic in this library.
 */
export type SearchResult<T> = Omit<T, 'exFlowPriority'> & {
  /** Ready-made ex-flow `priority` value (Math.round(score * 100)); lift it out of `data` before addEntity */
  exFlowPriority: number;
  /**
   * Normalized relevance score in the range 0.0 – 1.0.
   * Higher is more relevant.
   */
  score: number;
  /** Per-field breakdown of how the score was computed */
  fieldMatches: FieldMatch[];
};

/**
 * Results plus where each one came from: `rows[i]` is the index in the data of
 * `results[i]`. Returned by `searchWithRows` / `searchAsyncWithRows`; pass
 * `rows` back as `within` to narrow the next query.
 */
export interface SearchWithRows<T> {
  results: SearchResult<T>[];
  rows: Uint32Array;
}

// ---------------------------------------------------------------------------
// Scorer (low-level utilities exposed for custom use)
// ---------------------------------------------------------------------------

export interface ScorerAPI {
  /**
   * Returns 100 if a === b (after optional case normalisation), 0 otherwise.
   */
  exact(a: string, b: string, caseSensitive?: boolean): number;

  /**
   * Returns 80 if text starts with query, 0 otherwise.
   */
  startsWith(text: string, query: string, caseSensitive?: boolean): number;

  /**
   * Returns 65 if text contains query as a substring, 0 otherwise.
   */
  contains(text: string, query: string, caseSensitive?: boolean): number;

  /**
   * Returns a fuzzy score 0 – 55 derived from Levenshtein distance:
   *   score = (1 - distance / max(a.length, b.length)) × 55
   * Returns 0 if distance > fuzzyMaxDistance (decided from the length
   * difference alone when possible, without computing a distance).
   */
  fuzzy(a: string, b: string, fuzzyMaxDistance?: number, caseSensitive?: boolean): number;

  /**
   * Exact Levenshtein distance for strings of any length.
   * Myers bit-parallel O(n) when the shorter string is ≤ 32 characters,
   * a banded dynamic-programming fallback otherwise.
   */
  levenshtein(a: string, b: string): number;
}

// ---------------------------------------------------------------------------
// Re-exports
// ---------------------------------------------------------------------------

/**
 * Structural equivalent of ex-flow's `ExFlowResultItem` (same shape, looser
 * constraint). Declared inline so the published typings never import `ex-flow`,
 * which is an optional peer.
 */
export type ExFlowResultItem<T extends object> = Omit<T, 'exFlowPriority'> & { exFlowPriority: number };
