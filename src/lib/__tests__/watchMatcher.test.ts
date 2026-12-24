import { describe, expect, it } from 'vitest';
import type { RemnantRow, RemnantWatch } from '../../types/models';
import { evaluateWatches, formatWatchSummary, watchMatchesRow } from '../watchMatcher';

function makeRow(overrides: Partial<RemnantRow> = {}): RemnantRow {
  return {
    id: 'r1',
    sheetName: 'Львів',
    section: 'Залишки ДСП',
    productCode: '118131',
    name: 'ДСП Egger H1180 Дуб Галіфакс натуральний',
    brand: 'Egger',
    characteristicRaw: '2680х370',
    lengthMm: 2680,
    widthMm: 370,
    dimensionsLabel: '2680×370 мм',
    barcode: null,
    thickness: 18,
    thicknessLabel: '18 мм',
    quantity: 1,
    areaOrLength: 0.992,
    unitLabel: 'м²',
    price: 900,
    unitPrice: 907.26,
    ...overrides,
  };
}

function makeWatch(overrides: Partial<RemnantWatch> = {}): RemnantWatch {
  return {
    id: 'w1',
    label: '',
    enabled: true,
    query: '',
    brand: '',
    thickness: null,
    sizeMode: 'min',
    lengthMm: null,
    widthMm: null,
    areaSqm: null,
    maxPrice: null,
    createdAt: 1,
    lastMatchedCount: 0,
    lastMatchedAt: null,
    ...overrides,
  };
}

describe('watchMatcher', () => {
  it('matches query tokens, brand, thickness, size, and maxPrice', () => {
    const row = makeRow();

    expect(
      watchMatchesRow(
        row,
        makeWatch({
          query: 'egger галіфакс',
          brand: 'Egger',
          thickness: 18,
          sizeMode: 'min',
          lengthMm: 2000,
          widthMm: 350,
          maxPrice: 1000,
        }),
      ),
    ).toBe(true);

    expect(watchMatchesRow(row, makeWatch({ maxPrice: 850 }))).toBe(false);
    expect(watchMatchesRow(row, makeWatch({ thickness: 16 }))).toBe(false);
    expect(watchMatchesRow(row, makeWatch({ brand: 'Kronospan' }))).toBe(false);
    expect(
      watchMatchesRow(row, makeWatch({ sizeMode: 'max', lengthMm: 1000, widthMm: 300 })),
    ).toBe(false);
  });

  it('deduplicates notifications across runs and notifies if item reappears', () => {
    const row1 = makeRow({ productCode: '118131', characteristicRaw: '2680х370' });
    const row2 = makeRow({ id: 'r2', productCode: '20455', characteristicRaw: '1500х600' });
    const watch = makeWatch({ brand: 'Egger' });

    const run1 = evaluateWatches([row1], [watch], new Set());
    expect(run1.results[0].matches).toHaveLength(1);
    expect(run1.results[0].newMatches).toHaveLength(1);

    const run2 = evaluateWatches([row1, row2], [watch], new Set(run1.activeKeys));
    expect(run2.results[0].matches).toHaveLength(2);
    expect(run2.results[0].newMatches).toHaveLength(1);
    expect(run2.results[0].newMatches[0].productCode).toBe('20455');

    // When row1 disappears in run3, activeKeys no longer has row1
    const run3 = evaluateWatches([row2], [watch], new Set(run2.activeKeys));
    expect(run3.results[0].newMatches).toHaveLength(0);

    // If row1 reappears in run4, it counts as a new match again
    const run4 = evaluateWatches([row1, row2], [watch], new Set(run3.activeKeys));
    expect(run4.results[0].newMatches).toHaveLength(1);
    expect(run4.results[0].newMatches[0].productCode).toBe('118131');
  });

  it('formats a readable watch summary', () => {
    const summary = formatWatchSummary(
      makeWatch({
        query: 'H1180',
        brand: 'Egger',
        thickness: 18,
        sizeMode: 'min',
        lengthMm: 1200,
        widthMm: 500,
        maxPrice: 1500,
      }),
    );
    expect(summary).toContain('«H1180»');
    expect(summary).toContain('Egger');
    expect(summary).toContain('18 мм');
    expect(summary).toContain('від 1200×500 мм');
    expect(summary).toContain('до 1500 ₴');
  });
});
