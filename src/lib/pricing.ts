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

export function computeSavingsPercent(
  group: ProductGroup,
  enriched: EnrichedProduct | undefined,
): number | null {
  if (!enriched || enriched.price === null || enriched.price <= 0) return null;
  if (group.minUnitPrice === null || group.minUnitPrice <= 0) return null;

  const siteUnit = normalizeMeasure(enriched.measure);
  if (!siteUnit || siteUnit !== group.unitLabel) {
    return null;
  }

  const diffPct = Math.round(((enriched.price - group.minUnitPrice) / enriched.price) * 100);
  return Number.isFinite(diffPct) ? diffPct : null;
}
