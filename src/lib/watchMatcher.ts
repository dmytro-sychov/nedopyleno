import type { RemnantRow, RemnantWatch } from '../types/models';
import { remnantMatchesSize } from './sizeFilter';

export function watchMatchesRow(row: RemnantRow, watch: RemnantWatch): boolean {
  if (watch.brand && row.brand !== watch.brand) {
    return false;
  }

  if (watch.thickness !== null && row.thickness !== watch.thickness) {
    return false;
  }

  if (watch.maxPrice !== null) {
    if (row.price === null || row.price > watch.maxPrice) {
      return false;
    }
  }

  const query = watch.query.trim().toLowerCase();
  if (query) {
    const haystack = `${row.productCode} ${row.name} ${row.characteristicRaw}`.toLowerCase();
    const tokens = query.split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      if (!haystack.includes(token)) {
        return false;
      }
    }
  }

  if (
    watch.lengthMm !== null ||
    watch.widthMm !== null ||
    watch.areaSqm !== null
  ) {
    const fits = remnantMatchesSize(row, {
      mode: watch.sizeMode,
      minLengthMm: watch.lengthMm,
      minWidthMm: watch.widthMm,
      minAreaSqm: watch.areaSqm,
      allowRotation: true,
    });
    if (!fits) return false;
  }

  return true;
}

export function makeMatchKey(watchId: string, row: RemnantRow): string {
  return `${watchId}|${row.sheetName}|${row.productCode}|${row.characteristicRaw}`;
}

export interface WatchEvaluationItem {
  watch: RemnantWatch;
  matches: RemnantRow[];
  newMatches: RemnantRow[];
}

export function evaluateWatches(
  rows: RemnantRow[],
  watches: RemnantWatch[],
  previouslyNotifiedKeys: Set<string>,
): {
  results: WatchEvaluationItem[];
  activeKeys: string[];
} {
  const results: WatchEvaluationItem[] = [];
  const activeKeysSet = new Set<string>();

  for (const watch of watches) {
    if (!watch.enabled) continue;
    const matches: RemnantRow[] = [];
    const newMatches: RemnantRow[] = [];

    for (const row of rows) {
      if (!watchMatchesRow(row, watch)) continue;
      matches.push(row);
      const key = makeMatchKey(watch.id, row);
      activeKeysSet.add(key);
      if (!previouslyNotifiedKeys.has(key)) {
        newMatches.push(row);
      }
    }

    results.push({ watch, matches, newMatches });
  }

  return {
    results,
    activeKeys: Array.from(activeKeysSet),
  };
}

export function formatWatchSummary(watch: RemnantWatch): string {
  const parts: string[] = [];
  if (watch.query.trim()) parts.push(`«${watch.query.trim()}»`);
  if (watch.brand) parts.push(watch.brand);
  if (watch.thickness !== null) parts.push(`${watch.thickness} мм`);

  const modeWord = watch.sizeMode === 'max' ? 'до' : 'від';
  if (watch.lengthMm !== null && watch.widthMm !== null) {
    parts.push(`${modeWord} ${watch.lengthMm}×${watch.widthMm} мм`);
  } else if (watch.lengthMm !== null) {
    parts.push(`довжина ${modeWord} ${watch.lengthMm} мм`);
  } else if (watch.widthMm !== null) {
    parts.push(`ширина ${modeWord} ${watch.widthMm} мм`);
  }
  if (watch.areaSqm !== null) {
    parts.push(`площа ${modeWord} ${watch.areaSqm} м²`);
  }
  if (watch.maxPrice !== null) {
    parts.push(`до ${watch.maxPrice} ₴`);
  }
  return parts.length > 0 ? parts.join(' • ') : 'Будь-який залишок';
}
