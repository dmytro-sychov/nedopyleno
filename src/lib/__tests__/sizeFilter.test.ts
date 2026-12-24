import { describe, expect, it } from 'vitest';
import type { ProductGroup, RemnantRow } from '../../types/models';
import {
  filterGroupBySize,
  hasActiveSizeFilter,
  parseSizeFilterInput,
  remnantMatchesSize,
} from '../sizeFilter';

function makeRemnant(overrides: Partial<RemnantRow> = {}): RemnantRow {
  return {
    id: 'r1',
    sheetName: 'Львів',
    section: 'Залишки ДСП',
    productCode: '118131',
    name: 'ДСП Egger H1180',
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

function makeGroup(remnants: RemnantRow[]): ProductGroup {
  return {
    productCode: '118131',
    name: 'ДСП Egger H1180',
    brand: 'Egger',
    sheets: ['Львів'],
    sections: ['Залишки ДСП'],
    thicknesses: [18],
    remnants,
    totalPieces: remnants.reduce((a, r) => a + r.quantity, 0),
    totalArea: remnants.reduce((a, r) => a + (r.areaOrLength ?? 0), 0),
    minPrice: 500,
    maxPrice: 1200,
    minUnitPrice: 800,
    unitLabel: 'м²',
  };
}

describe('sizeFilter', () => {
  it('parses size filter inputs including comma decimals', () => {
    const sf = parseSizeFilterInput({
      minLength: '1200',
      minWidth: '400',
      minArea: '0,8',
      allowRotation: true,
    });
    expect(sf).toEqual({
      mode: 'min',
      minLengthMm: 1200,
      minWidthMm: 400,
      minAreaSqm: 0.8,
      allowRotation: true,
    });
    expect(hasActiveSizeFilter(sf)).toBe(true);
  });

  it('matches direct fit and 90-degree rotated fit when enabled', () => {
    const remnant = makeRemnant({ lengthMm: 800, widthMm: 1500 });

    const rotatedAllowed = parseSizeFilterInput({
      minLength: '1200',
      minWidth: '600',
      minArea: '',
      allowRotation: true,
    });
    expect(remnantMatchesSize(remnant, rotatedAllowed)).toBe(true);

    const rotatedDisallowed = parseSizeFilterInput({
      minLength: '1200',
      minWidth: '600',
      minArea: '',
      allowRotation: false,
    });
    expect(remnantMatchesSize(remnant, rotatedDisallowed)).toBe(false);
  });

  it('matches length-only including single-dimension countertops', () => {
    const countertop = makeRemnant({
      lengthMm: 1460,
      widthMm: null,
      unitLabel: 'м.п.',
      areaOrLength: 1.46,
    });
    const sfPass = parseSizeFilterInput({
      minLength: '1200',
      minWidth: '',
      minArea: '',
      allowRotation: true,
    });
    const sfFail = parseSizeFilterInput({
      minLength: '1600',
      minWidth: '',
      minArea: '',
      allowRotation: true,
    });
    const sfNeedsWidth = parseSizeFilterInput({
      minLength: '1200',
      minWidth: '300',
      minArea: '',
      allowRotation: true,
    });

    expect(remnantMatchesSize(countertop, sfPass)).toBe(true);
    expect(remnantMatchesSize(countertop, sfFail)).toBe(false);
    expect(remnantMatchesSize(countertop, sfNeedsWidth)).toBe(false);
  });

  it('matches minimum area in m²', () => {
    const r = makeRemnant({ lengthMm: 1000, widthMm: 800 }); // 0.8 m²
    const sfPass = parseSizeFilterInput({
      minLength: '',
      minWidth: '',
      minArea: '0,8',
      allowRotation: true,
    });
    const sfFail = parseSizeFilterInput({
      minLength: '',
      minWidth: '',
      minArea: '0.85',
      allowRotation: true,
    });

    expect(remnantMatchesSize(r, sfPass)).toBe(true);
    expect(remnantMatchesSize(r, sfFail)).toBe(false);
  });

  it('filters group remnants and recomputes aggregates', () => {
    const small = makeRemnant({
      id: 'small',
      lengthMm: 600,
      widthMm: 400,
      quantity: 2,
      areaOrLength: 0.48,
      price: 300,
      unitPrice: 625,
    });
    const large = makeRemnant({
      id: 'large',
      lengthMm: 2000,
      widthMm: 800,
      quantity: 1,
      areaOrLength: 1.6,
      price: 1200,
      unitPrice: 750,
    });
    const group = makeGroup([small, large]);

    const sf = parseSizeFilterInput({
      minLength: '1500',
      minWidth: '600',
      minArea: '',
      allowRotation: true,
    });

    const filtered = filterGroupBySize(group, sf);
    expect(filtered).not.toBeNull();
    expect(filtered?.remnants).toHaveLength(1);
    expect(filtered?.remnants[0].id).toBe('large');
    expect(filtered?.totalPieces).toBe(1);
    expect(filtered?.minPrice).toBe(1200);
    expect(filtered?.minUnitPrice).toBe(750);

    const impossible = parseSizeFilterInput({
      minLength: '3000',
      minWidth: '1000',
      minArea: '',
      allowRotation: true,
    });
    expect(filterGroupBySize(group, impossible)).toBeNull();
  });

  it('filters by max (до) mode for dimensions, length, width, and area', () => {
    const small = makeRemnant({ lengthMm: 500, widthMm: 300 }); // 0.15 m²
    const medium = makeRemnant({ lengthMm: 1000, widthMm: 600 }); // 0.60 m²

    const maxLxW = parseSizeFilterInput({
      sizeMode: 'max',
      minLength: '600',
      minWidth: '500',
      minArea: '',
    });
    expect(remnantMatchesSize(small, maxLxW)).toBe(true); // 500<=600 & 300<=500
    expect(remnantMatchesSize(medium, maxLxW)).toBe(false);

    const maxLen = parseSizeFilterInput({
      sizeMode: 'max',
      minLength: '500',
      minWidth: '',
      minArea: '',
    });
    expect(remnantMatchesSize(small, maxLen)).toBe(true);
    expect(remnantMatchesSize(medium, maxLen)).toBe(false);

    const maxArea = parseSizeFilterInput({
      sizeMode: 'max',
      minLength: '',
      minWidth: '',
      minArea: '0,2',
    });
    expect(remnantMatchesSize(small, maxArea)).toBe(true);
    expect(remnantMatchesSize(medium, maxArea)).toBe(false);
  });
});
