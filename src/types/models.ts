export type UnitLabel = 'м²' | 'м.п.' | 'шт';

export interface RemnantRow {
  id: string;
  sheetName: string;
  section: string;
  productCode: string;
  name: string;
  brand: string;
  characteristicRaw: string;
  lengthMm: number | null;
  widthMm: number | null;
  dimensionsLabel: string;
  barcode: string | null;
  thickness: number | null;
  thicknessLabel: string;
  quantity: number;
  areaOrLength: number | null;
  unitLabel: UnitLabel;
  price: number | null;
  unitPrice: number | null;
}

export interface ProductGroup {
  productCode: string;
  name: string;
  brand: string;
  sheets: string[];
  sections: string[];
  thicknesses: number[];
  remnants: RemnantRow[];
  totalPieces: number;
  totalArea: number;
  minPrice: number | null;
  maxPrice: number | null;
  minUnitPrice: number | null;
  unitLabel: UnitLabel;
}

export interface WorkbookRecord {
  id: 'latest';
  fetchedAt: number;
  source: 'auto' | 'manual';
  filename: string;
  cityId: string;
  cityKey: string;
  cityName: string;
  sheetNames: string[];
  rows: RemnantRow[];
}

export type MatchStatus = 'exact' | 'fuzzy' | 'not_found' | 'error';

export interface EnrichedProduct {
  productCode: string;
  title: string;
  productUrl: string | null;
  searchUrl: string;
  images: string[];
  price: number | null;
  oldPrice: number | null;
  currency: string;
  measure: string | null;
  availability: string | null;
  brand: string | null;
  fullLengthMm?: number | null;
  fullWidthMm?: number | null;
  fullAreaSqm?: number | null;
  hasNetSize?: boolean;
  netSizeLabel?: string | null;
  netSizeTooltip?: string | null;
  matchStatus: MatchStatus;
  errorMessage?: string;
  fetchedAt: number;
  cityId: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface ExtensionSettings {
  cacheTtlHours: number;
  theme: ThemePreference;
  enrichmentConcurrency: number;
  pageSize: number;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  cacheTtlHours: 24,
  theme: 'system',
  enrichmentConcurrency: 2,
  pageSize: 24,
};

export interface AcquireRemnantsSuccess {
  ok: true;
  xlsxUrl: string;
  cityId: string;
  cityKey: string;
  cityName: string;
  filename: string;
}

export interface AcquireRemnantsFailure {
  ok: false;
  error: string;
}

export type AcquireRemnantsResponse = AcquireRemnantsSuccess | AcquireRemnantsFailure;

export interface ActiveCityResponse {
  ok: boolean;
  cityId: string | null;
  cityKey: string | null;
}

export interface RemnantWatch {
  id: string;
  label: string;
  enabled: boolean;
  query: string;
  brand: string;
  thickness: number | null;
  sizeMode: 'min' | 'max';
  lengthMm: number | null;
  widthMm: number | null;
  areaSqm: number | null;
  maxPrice: number | null;
  createdAt: number;
  lastMatchedCount: number;
  lastMatchedAt: number | null;
}

export interface WatchScheduleConfig {
  enabled: boolean;
  intervalMinutes: number;
  lastCheckedAt: number | null;
  lastError: string | null;
}

export const DEFAULT_WATCH_SCHEDULE: WatchScheduleConfig = {
  enabled: false,
  intervalMinutes: 360,
  lastCheckedAt: null,
  lastError: null,
};

export interface WatchCheckResult {
  ok: boolean;
  checkedAt: number;
  totalNewMatches: number;
  matchedWatches: Array<{
    watchId: string;
    matchCount: number;
    newCount: number;
  }>;
  error?: string;
}
