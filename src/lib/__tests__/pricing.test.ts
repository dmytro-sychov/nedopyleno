import { describe, expect, it } from 'vitest';
import type { EnrichedProduct, ProductGroup } from '../../types/models';
import { computeSavingsPercent, convertSitePriceToExcelUnit } from '../pricing';

function makeGroup(overrides: Partial<ProductGroup> = {}): ProductGroup {
  return {
    productCode: '13453',
    name: 'ДСП лам. Egger U750 Яскраво-сірий ST9 2800х2070х18',
    brand: 'Egger',
    sheets: ['Львів'],
    sections: ['Залишки ДСП'],
    thicknesses: [18],
    remnants: [],
    totalPieces: 1,
    totalArea: 1,
    minPrice: 700,
    maxPrice: 700,
    minUnitPrice: 700,
    unitLabel: 'м²',
    ...overrides,
  };
}

function makeEnriched(overrides: Partial<EnrichedProduct> = {}): EnrichedProduct {
  return {
    productCode: '13453',
    title: 'ДСП лам. Egger U750 Яскраво-сірий ST9',
    productUrl: 'https://viyar.ua/ua/catalog/egger_u750_st9_yarko_seryy_18_mm/',
    searchUrl: 'https://viyar.ua/ua/search?page=1&q=13453',
    images: [],
    price: 5961.18,
    oldPrice: null,
    currency: 'UAH',
    measure: 'лист',
    availability: 'in_stock',
    brand: 'Egger',
    fullLengthMm: 2800,
    fullWidthMm: 2070,
    fullAreaSqm: 5.796,
    matchStatus: 'exact',
    fetchedAt: Date.now(),
    cityId: '67d2fa32a2f1420664e13d8b',
    ...overrides,
  };
}

describe('pricing conversion & savings', () => {
  it('converts ДСП sheet price (лист) to грн/м² and calculates savings %', () => {
    const group = makeGroup({ minUnitPrice: 700, unitLabel: 'м²' });
    const enriched = makeEnriched({
      price: 5961.18,
      measure: 'лист',
      fullLengthMm: 2800,
      fullWidthMm: 2070,
      fullAreaSqm: 5.796,
    });

    const converted = convertSitePriceToExcelUnit(group, enriched);
    expect(converted).not.toBeNull();
    expect(converted?.wasConverted).toBe(true);
    expect(converted?.unitLabel).toBe('м²');
    expect(converted?.unitPrice).toBeCloseTo(1028.5, 2);
    expect(converted?.originalPrice).toBe(5961.18);
    expect(converted?.originalMeasure).toBe('лист');

    // (1028.50 - 700) / 1028.50 = 31.94% -> 32%
    expect(computeSavingsPercent(group, enriched)).toBe(32);
  });

  it('converts Стільниця piece price (шт) to грн/м.п. using length in mm', () => {
    const group = makeGroup({
      productCode: '173677',
      name: 'Стільниця EGGER F676 4100х600х38',
      minUnitPrice: 1100,
      unitLabel: 'м.п.',
    });
    const enriched = makeEnriched({
      productCode: '173677',
      price: 6873.72,
      measure: 'шт',
      fullLengthMm: 4100,
      fullWidthMm: 600,
      fullAreaSqm: 4.1,
    });

    const converted = convertSitePriceToExcelUnit(group, enriched);
    expect(converted?.wasConverted).toBe(true);
    expect(converted?.unitLabel).toBe('м.п.');
    expect(converted?.unitPrice).toBeCloseTo(1676.52, 2);

    // (1676.52 - 1100) / 1676.52 = 34.39% -> 34%
    expect(computeSavingsPercent(group, enriched)).toBe(34);
  });

  it('falls back to dimensions parsed from Номенклатура when attributes are absent', () => {
    const group = makeGroup({
      name: 'ДСП Egger H1180 Дуб Галіфакс 2800х2070х18',
      minUnitPrice: 800,
      unitLabel: 'м²',
    });
    const enriched = makeEnriched({
      price: 5796,
      measure: 'лист',
      fullLengthMm: null,
      fullWidthMm: null,
      fullAreaSqm: null,
    });

    const converted = convertSitePriceToExcelUnit(group, enriched);
    expect(converted?.wasConverted).toBe(true);
    expect(converted?.unitPrice).toBe(1000);
    expect(computeSavingsPercent(group, enriched)).toBe(20);
  });

  it('returns direct price without conversion when site unit already matches Excel unit', () => {
    const group = makeGroup({ minUnitPrice: 800, unitLabel: 'м²' });
    const enriched = makeEnriched({ price: 1000, measure: 'м2' });

    const converted = convertSitePriceToExcelUnit(group, enriched);
    expect(converted?.wasConverted).toBe(false);
    expect(converted?.unitPrice).toBe(1000);
    expect(computeSavingsPercent(group, enriched)).toBe(20);
  });
});
