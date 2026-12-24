import * as XLSX from 'xlsx';
import type { ProductGroup, RemnantRow, UnitLabel } from '../types/models';

const KNOWN_BRANDS: Array<{ brand: string; pattern: RegExp }> = [
  { brand: 'Swiss Krono', pattern: /\bswiss\s*krono\b/i },
  { brand: 'Kronospan', pattern: /\bkronospan\b/i },
  { brand: 'Egger', pattern: /\begger\b/i },
  { brand: 'ARPA', pattern: /\barpa\b/i },
  { brand: 'FENIX', pattern: /\bfenix\b/i },
  { brand: 'Luxeform', pattern: /\bluxeform\b/i },
  { brand: 'RICCI', pattern: /\bricci\b/i },
  { brand: 'Fundermax', pattern: /\bfundermax\b/i },
  { brand: 'Gentas', pattern: /\bgentas\b/i },
];

export function detectBrand(name: string): string {
  for (const entry of KNOWN_BRANDS) {
    if (entry.pattern.test(name)) {
      return entry.brand;
    }
  }
  return 'Інше';
}

export function parseLocalizedNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\s\u00A0]/g, '').replace(',', '.').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function parseCharacteristic(raw: string): {
  characteristicRaw: string;
  lengthMm: number | null;
  widthMm: number | null;
  dimensionsLabel: string;
  barcode: string | null;
} {
  const characteristicRaw = raw.trim();
  const barcodeMatch = characteristicRaw.match(/(ШК-[^\s,;]+)/i);
  const barcode = barcodeMatch ? barcodeMatch[1] : null;

  const withoutBarcode = characteristicRaw.replace(/ШК-[^\s,;]+/gi, '').trim();
  const twoDimMatch = withoutBarcode.match(/(\d+(?:[.,]\d+)?)\s*[xх×*]\s*(\d+(?:[.,]\d+)?)/i);
  if (twoDimMatch) {
    const lengthMm = parseLocalizedNumber(twoDimMatch[1]);
    const widthMm = parseLocalizedNumber(twoDimMatch[2]);
    return {
      characteristicRaw,
      lengthMm,
      widthMm,
      dimensionsLabel:
        lengthMm !== null && widthMm !== null ? `${lengthMm}×${widthMm} мм` : withoutBarcode || characteristicRaw,
      barcode,
    };
  }

  const singleDimMatch = withoutBarcode.match(/^(\d+(?:[.,]\d+)?)$/);
  if (singleDimMatch) {
    const lengthMm = parseLocalizedNumber(singleDimMatch[1]);
    return {
      characteristicRaw,
      lengthMm,
      widthMm: null,
      dimensionsLabel: lengthMm !== null ? `${lengthMm} мм` : withoutBarcode,
      barcode,
    };
  }

  return {
    characteristicRaw,
    lengthMm: null,
    widthMm: null,
    dimensionsLabel: withoutBarcode || characteristicRaw || '—',
    barcode,
  };
}

function inferUnitLabel(sheetName: string, section: string, widthMm: number | null): UnitLabel {
  const ctx = `${sheetName} ${section}`.toLowerCase();
  if (ctx.includes('стільниц') || widthMm === null && ctx.includes('стільн')) {
    return 'м.п.';
  }
  return 'м²';
}

function isMergedFullWidthRow(sheet: XLSX.WorkSheet, rowIdx: number): boolean {
  const merges = sheet['!merges'] ?? [];
  for (const m of merges) {
    if (m.s.r <= rowIdx && m.e.r >= rowIdx && m.s.c === 0 && m.e.c >= 5) {
      return true;
    }
  }
  return false;
}

function cellText(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

export interface ParsedWorkbookResult {
  sheetNames: string[];
  rows: RemnantRow[];
}

export function parseRemnantsWorkbook(buffer: ArrayBuffer): ParsedWorkbookResult {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sheetNames = workbook.SheetNames.slice();
  const rows: RemnantRow[] = [];

  for (const sheetName of sheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: null,
      raw: true,
    });

    let currentSection = sheetName;

    for (let r = 0; r < matrix.length; r += 1) {
      const row = matrix[r] ?? [];
      const colA = cellText(row[0]);
      const colB = cellText(row[1]);
      const colC = cellText(row[2]);
      const colD = cellText(row[3]);
      const colE = cellText(row[4]);
      const colF = cellText(row[5]);
      const colG = cellText(row[6]);

      // Skip completely blank rows
      if (!colA && !colB && !colC && !colD && !colE && !colF && !colG) {
        continue;
      }

      // Skip header row (Row 1)
      if (r === 0 && /код/i.test(colA) && /номенклатур/i.test(colB)) {
        continue;
      }

      const otherColsEmpty = !colB && !colC && !colD && !colE && !colF && !colG;
      const isNumericCode = /^\d+$/.test(colA);

      // Section divider: merged full-width row OR non-numeric colA with empty B-G
      if ((isMergedFullWidthRow(sheet, r) && !isNumericCode && colA) || (!isNumericCode && colA && otherColsEmpty)) {
        currentSection = colA;
        continue;
      }

      if (!colA || !isNumericCode) {
        continue;
      }

      const parsedChar = parseCharacteristic(colC);
      const thickness = parseLocalizedNumber(row[3]);
      const quantityParsed = parseLocalizedNumber(row[4]);
      const quantity = quantityParsed !== null && quantityParsed > 0 ? Math.round(quantityParsed) : 1;
      const areaOrLength = parseLocalizedNumber(row[5]);
      const price = parseLocalizedNumber(row[6]);
      const unitLabel = inferUnitLabel(sheetName, currentSection, parsedChar.widthMm);
      const unitPrice =
        price !== null && price > 0 && areaOrLength !== null && areaOrLength > 0
          ? Math.round((price / areaOrLength) * 100) / 100
          : null;

      rows.push({
        id: `${sheetName}:${r}:${colA}`,
        sheetName,
        section: currentSection,
        productCode: colA,
        name: colB || `Товар ${colA}`,
        brand: detectBrand(colB),
        characteristicRaw: parsedChar.characteristicRaw,
        lengthMm: parsedChar.lengthMm,
        widthMm: parsedChar.widthMm,
        dimensionsLabel: parsedChar.dimensionsLabel,
        barcode: parsedChar.barcode,
        thickness,
        thicknessLabel: thickness !== null ? `${thickness} мм` : '—',
        quantity,
        areaOrLength,
        unitLabel,
        price,
        unitPrice,
      });
    }
  }

  return { sheetNames, rows };
}

export function groupRemnantsByProduct(
  rows: RemnantRow[],
  activeSheet: string | null,
): ProductGroup[] {
  const filtered = activeSheet ? rows.filter((r) => r.sheetName === activeSheet) : rows;
  const byCode = new Map<string, RemnantRow[]>();

  for (const row of filtered) {
    const list = byCode.get(row.productCode);
    if (list) {
      list.push(row);
    } else {
      byCode.set(row.productCode, [row]);
    }
  }

  const groups: ProductGroup[] = [];
  for (const [productCode, remnants] of byCode.entries()) {
    const first = remnants[0];
    const sheets = Array.from(new Set(remnants.map((r) => r.sheetName)));
    const sections = Array.from(new Set(remnants.map((r) => r.section)));
    const thicknesses = Array.from(
      new Set(remnants.map((r) => r.thickness).filter((t): t is number => t !== null)),
    ).sort((a, b) => a - b);

    let totalPieces = 0;
    let totalArea = 0;
    let minPrice: number | null = null;
    let maxPrice: number | null = null;
    let minUnitPrice: number | null = null;

    for (const r of remnants) {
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

    groups.push({
      productCode,
      name: first.name,
      brand: first.brand,
      sheets,
      sections,
      thicknesses,
      remnants,
      totalPieces,
      totalArea: Math.round(totalArea * 1000) / 1000,
      minPrice,
      maxPrice,
      minUnitPrice,
      unitLabel: first.unitLabel,
    });
  }

  return groups;
}
