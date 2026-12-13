import { createSearch, search } from '../src';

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

describe('README and guide examples', () => {
  it('guide, reusable class API: a one-character typo of a whole value still matches via the fuzzy tier', () => {
    const searcher = createSearch<Branch>({
      keys: [
        { name: 'name', weight: 1.0 },
        { name: 'address', weight: 0.5 },
      ],
      threshold: 0.3,
      sortAlgorithm: 'radix',
    });
    searcher.setData(branches);

    const r3 = searcher.search('สาขาสยามพารากอม'); // last letter mistyped: whole-value distance 1
    expect(r3.map((r) => r.id)).toEqual(['001']);
    expect(r3[0].fieldMatches.find((m) => m.key === 'name')?.matchType).toBe('fuzzy');
  });

  // The sample under "See it work" in the README, and the rows of docs/img/how-it-works.svg
  // (docs/img/build_images.py): change all three together.
  it('README "See it work": four tiers rank four rows and the fifth is left out', () => {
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

    expect(results.map((r) => `${r.score.toFixed(2)} ${r.fieldMatches[0].matchType} ${r.name}`)).toEqual([
      '1.00 exact Somchai',
      '0.80 startsWith Somchai Jaidee',
      '0.65 contains Khun Somchai',
      '0.47 fuzzy Somchay Dee',
    ]);
  });
});
