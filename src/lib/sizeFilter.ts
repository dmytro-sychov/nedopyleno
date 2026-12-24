import type { ProductGroup, RemnantRow } from '../types/models';

export type SizeFilterMode = 'min' | 'max';

export interface SizeFilter {
  mode: SizeFilterMode;
  minLengthMm: number | null;
  minWidthMm: number | null;
  minAreaSqm: number | null;
  allowRotation: boolean;
}

function parsePositiveFloat(raw: string): number | null {
  const cleaned = raw.replace(/[\s\u00A0]/g, '').replace(',', '.').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function parseSizeFilterInput(raw: {
  sizeMode?: SizeFilterMode;
  minLength: string;
  minWidth: string;
  minArea: string;
  allowRotation?: boolean;
}): SizeFilter {
  return {
    mode: raw.sizeMode ?? 'min',
    minLengthMm: parsePositiveFloat(raw.minLength),
    minWidthMm: parsePositiveFloat(raw.minWidth),
    minAreaSqm: parsePositiveFloat(raw.minArea),
    allowRotation: raw.allowRotation ?? true,
  };
}

export function hasActiveSizeFilter(sf: SizeFilter): boolean {
  return sf.minLengthMm !== null || sf.minWidthMm !== null || sf.minAreaSqm !== null;
}

function computeRemnantAreaSqm(remnant: RemnantRow): number | null {
  if (remnant.lengthMm !== null && remnant.widthMm !== null) {
    return (remnant.lengthMm * remnant.widthMm) / 1_000_000;
  }
  if (remnant.unitLabel === 'м²' && remnant.areaOrLength !== null && remnant.areaOrLength > 0) {
    return remnant.areaOrLength;
  }
  return null;
}

export function remnantMatchesSize(remnant: RemnantRow, sf: SizeFilter): boolean {
  const isMax = sf.mode === 'max';

  if (sf.minAreaSqm !== null) {
    const area = computeRemnantAreaSqm(remnant);
    if (area === null) return false;
    if (isMax ? area > sf.minAreaSqm : area < sf.minAreaSqm) {
      return false;
    }
  }

  const { minLengthMm, minWidthMm, allowRotation } = sf;

  if (minLengthMm !== null && minWidthMm !== null) {
    if (remnant.lengthMm === null || remnant.widthMm === null) {
      return false;
    }
    if (isMax) {
      const directFit = remnant.lengthMm <= minLengthMm && remnant.widthMm <= minWidthMm;
      const rotatedFit =
        allowRotation && remnant.lengthMm <= minWidthMm && remnant.widthMm <= minLengthMm;
      return directFit || rotatedFit;
    }
    const directFit = remnant.lengthMm >= minLengthMm && remnant.widthMm >= minWidthMm;
    const rotatedFit =
      allowRotation && remnant.lengthMm >= minWidthMm && remnant.widthMm >= minLengthMm;
    return directFit || rotatedFit;
  }

  if (minLengthMm !== null) {
    if (remnant.lengthMm === null) return false;
    if (isMax) {
      if (allowRotation && remnant.widthMm !== null) {
        return Math.min(remnant.lengthMm, remnant.widthMm) <= minLengthMm;
      }
      return remnant.lengthMm <= minLengthMm;
    }
    if (allowRotation && remnant.widthMm !== null) {
      return Math.max(remnant.lengthMm, remnant.widthMm) >= minLengthMm;
    }
    return remnant.lengthMm >= minLengthMm;
  }

  if (minWidthMm !== null) {
    if (isMax) {
      if (allowRotation && remnant.widthMm !== null && remnant.lengthMm !== null) {
        return Math.min(remnant.lengthMm, remnant.widthMm) <= minWidthMm;
      }
      return remnant.widthMm !== null && remnant.widthMm <= minWidthMm;
    }
    if (allowRotation) {
      if (remnant.widthMm !== null && remnant.lengthMm !== null) {
        return Math.max(remnant.lengthMm, remnant.widthMm) >= minWidthMm;
      }
      return remnant.widthMm !== null && remnant.widthMm >= minWidthMm;
    }
    return remnant.widthMm !== null && remnant.widthMm >= minWidthMm;
  }

  return true;
}

export function filterGroupBySize(group: ProductGroup, sf: SizeFilter): ProductGroup | null {
  if (!hasActiveSizeFilter(sf)) return group;

  const matching = group.remnants.filter((r) => remnantMatchesSize(r, sf));
  if (matching.length === 0) return null;
  if (matching.length === group.remnants.length) return group;

  const sheets = Array.from(new Set(matching.map((r) => r.sheetName)));
  const sections = Array.from(new Set(matching.map((r) => r.section)));
  const thicknesses = Array.from(
    new Set(matching.map((r) => r.thickness).filter((t): t is number => t !== null)),
  ).sort((a, b) => a - b);

  let totalPieces = 0;
  let totalArea = 0;
  let minPrice: number | null = null;
  let maxPrice: number | null = null;
  let minUnitPrice: number | null = null;

  for (const r of matching) {
    totalPieces += r.quantity;
    if (r.areaOrLength !== null) totalArea += r.areaOrLength;
    if (r.price !== null) {
      minPrice = minPrice === null ? r.price : Math.min(minPrice, r.price);
      maxPrice = maxPrice === null ? r.price : Math.max(maxPrice, r.price);
    }
    if (r.unitPrice !== null) {
      minUnitPrice = minUnitPrice === null ? r.unitPrice : Math.min(minUnitPrice, r.unitPrice);
    }
  }

  return {
    ...group,
    sheets,
    sections,
    thicknesses,
    remnants: matching,
    totalPieces,
    totalArea: Math.round(totalArea * 1000) / 1000,
    minPrice,
    maxPrice,
    minUnitPrice,
  };
}
