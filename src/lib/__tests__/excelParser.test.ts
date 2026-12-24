import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  detectBrand,
  groupRemnantsByProduct,
  parseCharacteristic,
  parseRemnantsWorkbook,
} from '../excelParser';

function buildWorkbookBuffer(): ArrayBuffer {
  const wb = XLSX.utils.book_new();

  const sheet1Data = [
    ['Код товару', 'Номенклатура', 'Характеристика', 'Товщина', 'Кількість', 'Кількість (площа)', 'Вартість'],
    ['Залишки ДСП', null, null, null, null, null, null],
    [null, null, null, null, null, null, null],
    ['118131', 'ДСП Egger H1180 Дуб Галіфакс натуральний', '2680х370 ШК-200*000000227799', '18', 2, '1,98', '1450,50'],
    ['118131', 'ДСП Egger H1180 Дуб Галіфакс натуральний', '1200x500', 18, 1, 0.6, null],
    ['Залишки МДФ', null, null, null, null, null, null],
    ['20455', 'МДФ Kronospan 8685 Білий', '1500×400', '18,6', 1, 0.6, 510],
  ];

  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Data);
  ws1['!merges'] = [
    { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
    { s: { r: 5, c: 0 }, e: { r: 5, c: 6 } },
  ];
  XLSX.utils.book_append_sheet(wb, ws1, 'Одеса');

  const sheet2Data = [
    ['Код товару', 'Номенклатура', 'Характеристика', 'Товщина', 'Кількість', 'Кількість (площа)', 'Вартість'],
    ['Залишки Стільниці Віскозна', null, null, null, null, null, null],
    ['55102', 'Стільниця Luxeform L204', '1460', 38, 1, 1.46, 2190],
    ['118131', 'ДСП Egger H1180 Дуб Галіфакс натуральний', '900х600', 18, 1, 0.54, 420],
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(sheet2Data);
  ws2['!merges'] = [{ s: { r: 1, c: 0 }, e: { r: 1, c: 6 } }];
  XLSX.utils.book_append_sheet(wb, ws2, 'Стільниці Віскозна');

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return out;
}

describe('excelParser', () => {
  it('parses Cyrillic dimensions, barcodes, and single lengths', () => {
    const twoDim = parseCharacteristic('2680х370 ШК-200*000000227799');
    expect(twoDim.lengthMm).toBe(2680);
    expect(twoDim.widthMm).toBe(370);
    expect(twoDim.barcode).toBe('ШК-200*000000227799');
    expect(twoDim.dimensionsLabel).toBe('2680×370 мм');

    const single = parseCharacteristic('1460');
    expect(single.lengthMm).toBe(1460);
    expect(single.widthMm).toBeNull();
    expect(single.dimensionsLabel).toBe('1460 мм');
  });

  it('detects known brands and falls back to Інше', () => {
    expect(detectBrand('ДСП Egger H1180')).toBe('Egger');
    expect(detectBrand('Плита Swiss Krono U112')).toBe('Swiss Krono');
    expect(detectBrand('Крайка невідома')).toBe('Інше');
  });

  it('parses multi-sheet workbook with merged dividers, blank rows, and unit prices', () => {
    const buffer = buildWorkbookBuffer();
    const parsed = parseRemnantsWorkbook(buffer);

    expect(parsed.sheetNames).toEqual(['Одеса', 'Стільниці Віскозна']);
    expect(parsed.rows).toHaveLength(5);

    const first = parsed.rows[0];
    expect(first.section).toBe('Залишки ДСП');
    expect(first.brand).toBe('Egger');
    expect(first.thickness).toBe(18);
    expect(first.quantity).toBe(2);
    expect(first.areaOrLength).toBe(1.98);
    expect(first.price).toBe(1450.5);
    expect(first.unitPrice).toBeCloseTo(1450.5 / 1.98, 2);

    const second = parsed.rows[1];
    expect(second.price).toBeNull();
    expect(second.unitPrice).toBeNull();

    const third = parsed.rows[2];
    expect(third.section).toBe('Залишки МДФ');
    expect(third.thickness).toBe(18.6);
    expect(third.unitPrice).toBe(850);

    const fourth = parsed.rows[3];
    expect(fourth.sheetName).toBe('Стільниці Віскозна');
    expect(fourth.unitLabel).toBe('м.п.');
    expect(fourth.unitPrice).toBe(1500);
  });

  it('groups rows by productCode across all sheets and per sheet', () => {
    const parsed = parseRemnantsWorkbook(buildWorkbookBuffer());
    const allGroups = groupRemnantsByProduct(parsed.rows, null);
    expect(allGroups).toHaveLength(3);

    const eggerGroup = allGroups.find((g) => g.productCode === '118131');
    expect(eggerGroup).toBeDefined();
    expect(eggerGroup?.remnants).toHaveLength(3);
    expect(eggerGroup?.sheets).toEqual(['Одеса', 'Стільниці Віскозна']);
    expect(eggerGroup?.totalPieces).toBe(4);

    const sheet1Groups = groupRemnantsByProduct(parsed.rows, 'Одеса');
    expect(sheet1Groups).toHaveLength(2);
  });
});
