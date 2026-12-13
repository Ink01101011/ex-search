/**
 * `immutableData` off against on: a warm search over data whose keys all have
 * a dictionary, at 100k rows × 4 keys of 2–3 words (about 3,200 distinct
 * texts per key). Every search uses another query than the one before it, so
 * the dictionaries score their texts again each time. Two sets of queries:
 * `fewHits` match few rows or none (the time is scoring), `manyHits` match
 * thousands (the time is mostly building the results, which the option does
 * not change).
 *
 *   pnpm exec tsx bench/immutable-data.bench.ts            # 5 processes, prints the medians
 *   pnpm exec tsx bench/immutable-data.bench.ts --write    # and writes bench/results/<date>-immutable-data.json
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform } from 'node:os';
import { join } from 'node:path';
import { quickSort } from 'exsorted';
import { createSearch } from '../src';

const ROWS = 100_000;
const PROCESSES = 5;
const ROUNDS = 5;
const QUERIES = {
  fewHits: ['zomchxq', 'jqidxe', 'chiang mxq', 'phukxtq', 'ratchazimq', 'bxxnmeq'],
  manyHits: ['somchey', 'jaidee', 'chiang mai', 'phuket', 'ratchasim', 'boonmee'],
} as const;
const SETS = ['fewHits', 'manyHits'] as const;
const MODES = ['word', 'value'] as const;

type Row = { name: string; city: string; team: string; role: string };
type Case = `${(typeof MODES)[number]}.${(typeof SETS)[number]}`;
type Sample = Record<Case, { off: number; on: number; hits: number }>;

const SYLLABLES = ['som', 'chai', 'jai', 'dee', 'boon', 'mee', 'rak', 'thai', 'sri', 'suk', 'thong', 'wan', 'nakhon'];
const WORDS: string[] = [];
for (const a of SYLLABLES) for (const b of SYLLABLES) if (a !== b && WORDS.length < 58) WORDS.push(a + b);
WORDS.splice(0, 6, 'somchai', 'jaidee', 'chiang', 'mai', 'phuket', 'ratchasima');

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** A text of two words out of 58; every third one has a third word. */
function text(rand: () => number, salt: number): string {
  const a = Math.floor(rand() * 58);
  const b = Math.floor(rand() * 57);
  const third = (a * 57 + b + salt) % 3 === 0 ? ` ${WORDS[(a + b + salt) % 58]}` : '';
  return `${WORDS[a]} ${WORDS[(a + 1 + b) % 58]}${third}`;
}

function makeData(): Row[] {
  const rand = rng(20261213);
  const data: Row[] = [];
  for (let i = 0; i < ROWS; i++) {
    data.push({ name: text(rand, 0), city: text(rand, 1), team: text(rand, 2), role: text(rand, 3) });
  }
  return data;
}

const keys = [
  { name: 'name' as const, weight: 1 },
  { name: 'city' as const, weight: 0.6 },
  { name: 'team' as const, weight: 0.5 },
  { name: 'role' as const, weight: 0.3 },
];

const median = (xs: number[]): number => quickSort([...xs], (a, b) => a - b)[Math.floor(xs.length / 2)];

function measure(): Sample {
  const data = makeData();
  const out = {} as Sample;
  for (const fuzzyMode of MODES) {
    for (const set of SETS) {
      const queries = QUERIES[set];
      const off = createSearch<Row>({ keys, fuzzyMode }).setData(data);
      const on = createSearch<Row>({ keys, fuzzyMode, immutableData: true }).setData(data);
      let hits = 0;
      // Builds the dictionaries and lets the JIT settle; also checks the two agree.
      for (let warm = 0; warm < 3; warm++) {
        for (const q of queries) {
          const a = off.searchWithRows(q).rows;
          const b = on.searchWithRows(q).rows;
          if (a.length !== b.length || a.some((row, i) => row !== b[i])) throw new Error(`results differ for "${q}"`);
          if (warm === 0) hits += a.length;
        }
      }
      const times = { off: [] as number[], on: [] as number[] };
      for (let round = 0; round < ROUNDS; round++) {
        for (const q of queries) {
          for (const [name, engine] of [
            ['off', off],
            ['on', on],
          ] as const) {
            const t = performance.now();
            engine.search(q);
            times[name].push(performance.now() - t);
          }
        }
      }
      out[`${fuzzyMode}.${set}`] = { off: median(times.off), on: median(times.on), hits: hits / queries.length };
    }
  }
  return out;
}

if (process.argv.includes('--child')) {
  process.stdout.write(JSON.stringify(measure()));
} else {
  const samples: Sample[] = [];
  for (let i = 0; i < PROCESSES; i++) {
    const child = spawnSync(process.execPath, [...process.execArgv, process.argv[1], '--child'], { encoding: 'utf8' });
    if (child.status !== 0) throw new Error(child.stderr);
    samples.push(JSON.parse(child.stdout) as Sample);
  }
  const round1 = (x: number): number => Math.round(x * 10) / 10;
  const cases = MODES.flatMap((mode) => SETS.map((set) => `${mode}.${set}` as Case));
  const results = Object.fromEntries(
    cases.map((c) => [
      c,
      {
        immutableDataOffMs: round1(median(samples.map((s) => s[c].off))),
        immutableDataOnMs: round1(median(samples.map((s) => s[c].on))),
        meanHitsPerQuery: Math.round(samples[0][c].hits),
      },
    ]),
  );
  const report = {
    measured: new Date().toISOString().slice(0, 10),
    setup: {
      rows: ROWS,
      keys: keys.length,
      distinctTextsPerKey: new Set(makeData().map((r) => r.name)).size,
      queries: QUERIES,
      statistic: `median of ${PROCESSES} processes; in each, the median of ${ROUNDS * QUERIES.fewHits.length} warm searches per case`,
      node: process.version,
      machine: `${cpus()[0].model}, ${platform()} ${arch()}`,
    },
    results,
  };
  console.log(JSON.stringify(report, null, 2));
  if (process.argv.includes('--write')) {
    const dir = join(__dirname, 'results');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${report.measured}-immutable-data.json`);
    writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
    console.log(`written: ${file}`);
  }
}
