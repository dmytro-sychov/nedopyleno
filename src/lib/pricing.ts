import type { EnrichedProduct, ProductGroup, UnitLabel } from '../types/models';

export function formatUah(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Ціна не вказана';
  }
  return `${value.toLocaleString('uk-UA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ₴`;
}

function normalizeMeasure(measure: string | null | undefined): UnitLabel | null {
  if (!measure) return null;
  const m = measure.toLowerCase().trim();
  if (m.includes('м2') || m.includes('м²') || m.includes('кв')) return 'м²';
  if (m.includes('м.п') || m.includes('пог') || m === 'м') return 'м.п.';
  if (m.includes('шт') || m.includes('лист')) return 'шт';
  return null;
}

export function parseDimensionsFromText(
  text: string | null | undefined,
): { lengthMm: number; widthMm: number } | null {
  if (!text) return null;
  const match = text.match(/(\d{3,4})\s*(?:[xх×*]|kh)\s*(\d{3,4})/i);
  if (!match) return null;
  const lengthMm = Number.parseInt(match[1], 10);
  const widthMm = Number.parseInt(match[2], 10);
  if (lengthMm >= 500 && widthMm >= 200) {
    return { lengthMm, widthMm };
  }
  return null;
}

export interface ConvertedSitePrice {
  unitPrice: number;
  unitLabel: UnitLabel;
  wasConverted: boolean;
  originalPrice: number;
  originalMeasure: string | null;
}

export function convertSitePriceToExcelUnit(
  group: ProductGroup,
  enriched: EnrichedProduct | undefined,
): ConvertedSitePrice | null {
  if (!enriched || enriched.price === null || enriched.price <= 0) return null;

  const siteUnit = normalizeMeasure(enriched.measure);
  if (siteUnit === group.unitLabel) {
    return {
      unitPrice: enriched.price,
      unitLabel: group.unitLabel,
      wasConverted: false,
      originalPrice: enriched.price,
      originalMeasure: enriched.measure,
    };
  }

  if (siteUnit === 'шт' || siteUnit === null) {
    const fallbackDims =
      parseDimensionsFromText(group.name) ??
      parseDimensionsFromText(enriched.title) ??
      parseDimensionsFromText(enriched.productUrl);

    const lengthMm = enriched.fullLengthMm ?? fallbackDims?.lengthMm ?? null;
    const widthMm = enriched.fullWidthMm ?? fallbackDims?.widthMm ?? null;

    if (group.unitLabel === 'м²') {
      const areaSqm =
        lengthMm && widthMm
          ? (lengthMm * widthMm) / 1_000_000
          : enriched.fullAreaSqm ?? null;

      if (areaSqm && areaSqm > 0) {
        return {
          unitPrice: Math.round((enriched.price / areaSqm) * 100) / 100,
          unitLabel: 'м²',
          wasConverted: true,
          originalPrice: enriched.price,
          originalMeasure: enriched.measure,
        };
      }
    }

    if (group.unitLabel === 'м.п.') {
      const lengthM = lengthMm ? lengthMm / 1000 : enriched.fullAreaSqm ?? null;
      if (lengthM && lengthM > 0) {
        return {
          unitPrice: Math.round((enriched.price / lengthM) * 100) / 100,
          unitLabel: 'м.п.',
          wasConverted: true,
          originalPrice: enriched.price,
          originalMeasure: enriched.measure,
        };
      }
    }
  }

  return null;
}

export function computeSavingsPercent(
  group: ProductGroup,
  enriched: EnrichedProduct | undefined,
): number | null {
  if (group.minUnitPrice === null || group.minUnitPrice <= 0) return null;
  const converted = convertSitePriceToExcelUnit(group, enriched);
  if (!converted || converted.unitPrice <= 0) return null;

  const diffPct = Math.round(
    ((converted.unitPrice - group.minUnitPrice) / converted.unitPrice) * 100,
  );
  return Number.isFinite(diffPct) ? diffPct : null;
}
