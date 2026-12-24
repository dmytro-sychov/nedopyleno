import type { EnrichedProduct } from '../types/models';
import {
  decryptViyarEnvelope,
  deriveViyarKeys,
  isEncryptedEnvelope,
  signViyarRequest,
  type ViyarDerivedKeys,
} from './viyarCrypto';

const VIYAR_ORIGIN = 'https://viyar.ua';
const DEFAULT_CITY_ID = '67d2fa32a2f1420664e13d8a'; // Київ

export class ViyarHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ViyarHttpError';
    this.status = status;
  }
}

interface BootstrapSession {
  keys: ViyarDerivedKeys;
  expSec: number;
  skewMs: number;
}

let cachedSession: BootstrapSession | null = null;
let sessionPromise: Promise<BootstrapSession> | null = null;
let cachedAnonUid: string | null = null;

function getAnonUid(): string {
  if (!cachedAnonUid) {
    cachedAnonUid =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : '00000000-0000-4000-8000-000000000000';
  }
  return cachedAnonUid;
}

async function getBootstrapSession(forceRefresh = false): Promise<BootstrapSession> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (!forceRefresh && cachedSession && cachedSession.expSec - 30 > nowSec) {
    return cachedSession;
  }
  if (!forceRefresh && sessionPromise) {
    return sessionPromise;
  }

  sessionPromise = (async () => {
    const res = await fetch(`${VIYAR_ORIGIN}/__hmac/bootstrap`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new ViyarHttpError(`Bootstrap failed (${res.status})`, res.status);
    }
    const json = (await res.json()) as { secret: string; exp: number; now?: number };
    const keys = await deriveViyarKeys(json.secret);
    const skewMs = typeof json.now === 'number' ? json.now - Date.now() : 0;
    const session: BootstrapSession = { keys, expSec: json.exp, skewMs };
    cachedSession = session;
    return session;
  })();

  try {
    return await sessionPromise;
  } finally {
    sessionPromise = null;
  }
}

export async function signedViyarGet<T = unknown>(pathWithSearch: string): Promise<T> {
  const url = new URL(pathWithSearch, VIYAR_ORIGIN);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const session = await getBootstrapSession(attempt > 0);
    const tsMs = Date.now() + session.skewMs;
    const headers = await signViyarRequest(
      session.keys.sigKey,
      'GET',
      url.pathname + url.search,
      null,
      tsMs,
    );

    const res = await fetch(url.toString(), {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...headers,
      },
    });

    if ((res.status === 401 || res.status === 403) && attempt === 0) {
      cachedSession = null;
      continue;
    }

    if (!res.ok) {
      throw new ViyarHttpError(`Viyar API ${url.pathname} failed (${res.status})`, res.status);
    }

    const body = (await res.json()) as unknown;
    if (isEncryptedEnvelope(body)) {
      try {
        return await decryptViyarEnvelope<T>(session.keys.encKey, url.pathname, body);
      } catch (err) {
        if (attempt === 0) {
          cachedSession = null;
          continue;
        }
        throw err;
      }
    }
    return body as T;
  }

  throw new Error('Failed to complete signed Viyar request');
}

export function normalizeViyarUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl || typeof pathOrUrl !== 'string') return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  return `${VIYAR_ORIGIN}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

function toProductPageUrl(slugOrUrl: string | null | undefined): string | null {
  if (!slugOrUrl) return null;
  const s = slugOrUrl.trim();
  if (!s) return null;
  if (s.startsWith('http://') || s.startsWith('https://')) return s;
  if (s.startsWith('/ua/') || s.startsWith('/ru/')) return `${VIYAR_ORIGIN}${s}`;
  if (s.startsWith('/catalog/')) return `${VIYAR_ORIGIN}/ua${s}`;
  if (s.startsWith('/')) return `${VIYAR_ORIGIN}${s}`;
  return `${VIYAR_ORIGIN}/ua/catalog/${s.replace(/^\/+|\/+$/g, '')}/`;
}

function parseNumericPrice(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/\s+/g, '').replace(',', '.');
    const n = Number.parseFloat(cleaned);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function extractMeasure(item: Record<string, unknown>): string | null {
  if (typeof item.base_measure === 'string' && item.base_measure.trim()) {
    return item.base_measure.trim();
  }
  if (item.base_measure && typeof item.base_measure === 'object') {
    const bm = item.base_measure as Record<string, unknown>;
    if (typeof bm.name === 'string' && bm.name.trim()) {
      return bm.name.trim();
    }
  }
  if (typeof item.measure === 'string' && item.measure.trim()) {
    return item.measure.trim();
  }
  if (Array.isArray(item.measures) && item.measures.length > 0) {
    const baseId = item.base_measure_id;
    const match = item.measures.find(
      (m) => m && typeof m === 'object' && (m as Record<string, unknown>).measure_id === baseId,
    ) as Record<string, unknown> | undefined;
    const target = match ?? (item.measures[0] as Record<string, unknown> | undefined);
    if (target && typeof target.measure === 'string' && target.measure.trim()) {
      return target.measure.trim();
    }
  }
  return null;
}

function extractImages(item: Record<string, unknown>): string[] {
  const urls = new Set<string>();
  const add = (candidate: unknown) => {
    if (typeof candidate === 'string') {
      const normalized = normalizeViyarUrl(candidate);
      if (normalized) urls.add(normalized);
    }
  };

  add(item.preview_path);
  add(item.preview_path_old);
  add(item.picture);
  add(item.image);
  add(item.image_url);
  add(item.photo);

  if (Array.isArray(item.images)) {
    for (const img of item.images) {
      if (typeof img === 'string') add(img);
      else if (img && typeof img === 'object') {
        const obj = img as Record<string, unknown>;
        add(obj.path ?? obj.url ?? obj.src ?? obj.preview_path);
      }
    }
  }
  if (Array.isArray(item.photos)) {
    for (const img of item.photos) {
      if (typeof img === 'string') add(img);
      else if (img && typeof img === 'object') {
        const obj = img as Record<string, unknown>;
        add(obj.path ?? obj.url ?? obj.src ?? obj.preview_path);
      }
    }
  }
  return Array.from(urls);
}

function unwrapItem(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw._source && typeof raw._source === 'object' && !Array.isArray(raw._source)) {
    return raw._source as Record<string, unknown>;
  }
  return raw;
}

function flattenItems(arr: unknown[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const entry of arr) {
    if (Array.isArray(entry)) {
      out.push(...flattenItems(entry));
    } else if (entry && typeof entry === 'object') {
      out.push(unwrapItem(entry as Record<string, unknown>));
    }
  }
  return out;
}

export function extractItemsArray(payload: unknown): Record<string, unknown>[] {
  if (!payload) return [];
  if (Array.isArray(payload)) {
    const out: Record<string, unknown>[] = [];
    for (const entry of payload) {
      if (Array.isArray(entry)) {
        out.push(...flattenItems(entry));
      } else if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        if (Array.isArray(obj.items)) {
          out.push(...flattenItems(obj.items));
        } else {
          out.push(unwrapItem(obj));
        }
      }
    }
    return out;
  }
  if (typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;

  // Elasticsearch: { hits: { hits: [ { _source: {...} } ] } }
  if (obj.hits && typeof obj.hits === 'object' && !Array.isArray(obj.hits)) {
    const innerHits = (obj.hits as Record<string, unknown>).hits;
    if (Array.isArray(innerHits)) {
      return flattenItems(innerHits);
    }
  }

  for (const key of ['items', 'products', 'results', 'data', 'hits', 'list']) {
    const val = obj[key];
    if (Array.isArray(val)) {
      const extracted = extractItemsArray(val);
      if (extracted.length > 0) return extracted;
    } else if (val && typeof val === 'object') {
      const nested = extractItemsArray(val);
      if (nested.length > 0) return nested;
    }
  }
  return [];
}

function isExactCodeMatch(item: Record<string, unknown>, cleanCode: string): boolean {
  const candidates = [item.product_code, item.code, item.sku, item.id];
  const normalizedTarget = cleanCode.replace(/^0+/, '') || cleanCode;
  for (const c of candidates) {
    if (c === null || c === undefined) continue;
    const str = String(c).trim();
    if (!str) continue;
    if (str === cleanCode) return true;
    if (/^\d+$/.test(str) && /^\d+$/.test(cleanCode)) {
      if ((str.replace(/^0+/, '') || str) === normalizedTarget) return true;
    }
  }
  return false;
}

function parsePositiveDimension(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[\s\u00A0]/g, '').replace(',', '.');
    const match = cleaned.match(/(\d+(?:\.\d+)?)/);
    if (match) {
      const n = Number.parseFloat(match[1]);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

function parseDimensionsFromTextOrSlug(text: string): { lengthMm: number; widthMm: number } | null {
  const match = text.match(/(\d{3,4})\s*(?:[xх×*]|kh)\s*(\d{3,4})/i);
  if (!match) return null;
  const lengthMm = Number.parseInt(match[1], 10);
  const widthMm = Number.parseInt(match[2], 10);
  if (lengthMm >= 500 && widthMm >= 200) {
    return { lengthMm, widthMm };
  }
  return null;
}

function extractFullDimensions(item: Record<string, unknown>): {
  fullLengthMm: number | null;
  fullWidthMm: number | null;
  fullAreaSqm: number | null;
} {
  let fullLengthMm: number | null = null;
  let fullWidthMm: number | null = null;
  let fullAreaSqm: number | null = null;

  if (Array.isArray(item.attributes)) {
    for (const attr of item.attributes) {
      if (!attr || typeof attr !== 'object') continue;
      const rec = attr as Record<string, unknown>;
      const name = typeof rec.characteristic_name === 'string' ? rec.characteristic_name.toLowerCase() : '';
      const val = parsePositiveDimension(rec.characteristic_value);
      if (val === null) continue;

      if (name.includes('довжина')) {
        fullLengthMm = val;
      } else if (name.includes('ширина')) {
        fullWidthMm = val;
      } else if (name.includes('площа')) {
        fullAreaSqm = val;
      }
    }
  }

  if (fullLengthMm === null || fullWidthMm === null) {
    const candidates = [item.product_title, item.title, item.name, item.slug, item.url];
    for (const c of candidates) {
      if (typeof c !== 'string') continue;
      const parsed = parseDimensionsFromTextOrSlug(c);
      if (parsed) {
        fullLengthMm = fullLengthMm ?? parsed.lengthMm;
        fullWidthMm = fullWidthMm ?? parsed.widthMm;
        break;
      }
    }
  }

  return { fullLengthMm, fullWidthMm, fullAreaSqm };
}

function extractNetSizeOption(item: Record<string, unknown>): {
  hasNetSize: boolean;
  netSizeLabel: string | null;
  netSizeTooltip: string | null;
} {
  if (!Array.isArray(item.options) || item.options.length === 0) {
    return { hasNetSize: false, netSizeLabel: null, netSizeTooltip: null };
  }

  const now = Date.now();
  const candidates: Array<{
    type: string;
    title: string;
    description: string;
  }> = [];

  for (const rawOpt of item.options) {
    if (!rawOpt || typeof rawOpt !== 'object') continue;
    const opt = rawOpt as Record<string, unknown>;
    const type = typeof opt.type === 'string' ? opt.type.trim() : '';
    if (typeof opt.expired_at === 'string' && opt.expired_at) {
      const expMs = Date.parse(opt.expired_at);
      if (Number.isFinite(expMs) && expMs <= now) continue;
    }

    const tooltip =
      opt.tooltip && typeof opt.tooltip === 'object'
        ? (opt.tooltip as Record<string, unknown>)
        : null;
    const title = typeof tooltip?.title === 'string' ? tooltip.title.trim() : '';
    const description =
      typeof tooltip?.description === 'string' ? tooltip.description.trim() : '';

    if (
      type === 'net_size' ||
      type === 'production_orders' ||
      /чистий\s+розмір/i.test(title)
    ) {
      candidates.push({ type, title, description });
    }
  }

  if (candidates.length === 0) {
    return { hasNetSize: false, netSizeLabel: null, netSizeTooltip: null };
  }

  const chosen =
    candidates.find((c) => c.type === 'net_size') ?? candidates[0];
  const label =
    chosen.type === 'production_orders'
      ? 'Чистий розмір (виробн.)'
      : 'Чистий розмір';
  const tooltipText =
    [chosen.title, chosen.description].filter(Boolean).join(' — ') || label;

  return {
    hasNetSize: true,
    netSizeLabel: label,
    netSizeTooltip: tooltipText,
  };
}

function mapCatalogItem(
  item: Record<string, unknown>,
  code: string,
  cityId: string,
  searchUrl: string,
  isExact: boolean,
): EnrichedProduct {
  const title =
    (typeof item.product_title === 'string' && item.product_title) ||
    (typeof item.title === 'string' && item.title) ||
    (typeof item.name === 'string' && item.name) ||
    `Товар ${code}`;
  const slug =
    (typeof item.slug === 'string' && item.slug) ||
    (typeof item.url === 'string' && item.url) ||
    (typeof item.href === 'string' && item.href) ||
    null;

  const rawCurrency = typeof item.currency === 'string' ? item.currency.trim() : '';
  const currency = !rawCurrency || rawCurrency === 'грн' ? 'UAH' : rawCurrency;
  const dims = extractFullDimensions(item);
  const netSize = extractNetSizeOption(item);

  return {
    productCode: code,
    title: title.trim(),
    productUrl: toProductPageUrl(slug),
    searchUrl,
    images: extractImages(item),
    price: parseNumericPrice(item.price),
    oldPrice: parseNumericPrice(item.oldprice ?? item.old_price),
    currency,
    measure: extractMeasure(item),
    availability:
      (typeof item.availability_status_type === 'string' && item.availability_status_type) ||
      (typeof item.presence === 'string' && item.presence) ||
      null,
    brand: typeof item.brand === 'string' ? item.brand : null,
    fullLengthMm: dims.fullLengthMm,
    fullWidthMm: dims.fullWidthMm,
    fullAreaSqm: dims.fullAreaSqm,
    hasNetSize: netSize.hasNetSize,
    netSizeLabel: netSize.netSizeLabel,
    netSizeTooltip: netSize.netSizeTooltip,
    matchStatus: isExact ? 'exact' : 'fuzzy',
    fetchedAt: Date.now(),
    cityId,
  };
}

export function mapSearchPayloadToEnriched(
  payload: unknown,
  code: string,
  cityId: string,
  searchUrl: string,
): EnrichedProduct | null {
  const items = extractItemsArray(payload);
  if (items.length === 0) return null;
  const exact = items.find((it) => isExactCodeMatch(it, code));
  const chosen = exact ?? items[0];
  return mapCatalogItem(chosen, code, cityId, searchUrl, Boolean(exact));
}

async function fallbackHtmlSearch(
  code: string,
  cityId: string,
  searchUrl: string,
): Promise<EnrichedProduct> {
  const res = await fetch(searchUrl, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new ViyarHttpError(`Search page failed (${res.status})`, res.status);
  }
  const html = await res.text();
  if (typeof DOMParser === 'undefined') {
    return {
      productCode: code,
      title: `Товар ${code}`,
      productUrl: null,
      searchUrl,
      images: [],
      price: null,
      oldPrice: null,
      currency: 'UAH',
      measure: null,
      availability: null,
      brand: null,
      matchStatus: 'not_found',
      fetchedAt: Date.now(),
      cityId,
    };
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const cards = Array.from(doc.querySelectorAll('a[data-gtm-event="open_item"]'));
  if (cards.length === 0) {
    return {
      productCode: code,
      title: `Товар ${code}`,
      productUrl: null,
      searchUrl,
      images: [],
      price: null,
      oldPrice: null,
      currency: 'UAH',
      measure: null,
      availability: null,
      brand: null,
      matchStatus: 'not_found',
      fetchedAt: Date.now(),
      cityId,
    };
  }

  const exactCard = cards.find((el) => el.getAttribute('data-gtm-item-id')?.trim() === code);
  const chosen = exactCard ?? cards[0];
  const cardRoot = chosen.closest('[class*="card"]') ?? chosen.parentElement;
  const href = chosen.getAttribute('href');
  const title =
    chosen.getAttribute('data-gtm-item-name')?.trim() ||
    chosen.textContent?.trim() ||
    `Товар ${code}`;
  const imgSrc = cardRoot?.querySelector('img')?.getAttribute('src') ?? null;
  const priceText = cardRoot?.querySelector('div.text-lg.font-semibold')?.textContent ?? '';
  const priceMatch = priceText.match(/(\d[\d\s]*[.,]?\d*)/);
  const price = priceMatch ? parseNumericPrice(priceMatch[1]) : null;
  const unitMatch = priceText.match(/\/\s*([^\s]+)/);

  return {
    productCode: code,
    title,
    productUrl: toProductPageUrl(href),
    searchUrl,
    images: imgSrc ? [normalizeViyarUrl(imgSrc)!].filter(Boolean) : [],
    price,
    oldPrice: null,
    currency: 'UAH',
    measure: unitMatch ? unitMatch[1] : null,
    availability: null,
    brand: null,
    matchStatus: exactCard ? 'exact' : 'fuzzy',
    fetchedAt: Date.now(),
    cityId,
  };
}

export async function lookupProductByCode(
  code: string,
  options: { cityId?: string; cityKey?: string } = {},
): Promise<EnrichedProduct> {
  const cleanCode = code.trim();
  const cityId = options.cityId || DEFAULT_CITY_ID;
  const cityKey = options.cityKey || 'KYIV';
  const searchUrl = `${VIYAR_ORIGIN}/ua/search?page=1&q=${encodeURIComponent(cleanCode)}`;

  // 1. Primary: exact catalog search by product_code
  try {
    const filterQuery = JSON.stringify({ product_code: { $in: [cleanCode] } });
    const catalogPath = `/apiNew/catalog/search?filter_query=${encodeURIComponent(filterQuery)}&page=1&limit=5&city_id=${encodeURIComponent(cityId)}&lang=uk`;
    const catalogPayload = await signedViyarGet<unknown>(catalogPath);
    const mapped = mapSearchPayloadToEnriched(catalogPayload, cleanCode, cityId, searchUrl);
    if (mapped) return mapped;
  } catch (err) {
    if (err instanceof ViyarHttpError && (err.status === 429 || err.status >= 500)) {
      throw err;
    }
  }

  // 2. Secondary: multisearch endpoint
  try {
    const msPath = `/apiNew/multisearch/search?query=${encodeURIComponent(cleanCode)}&uid=${encodeURIComponent(getAnonUid())}&lang=uk&categories=0&limit=5&offset=0&fields=true&location=${encodeURIComponent(cityKey)}`;
    const msPayload = await signedViyarGet<unknown>(msPath);
    const mapped = mapSearchPayloadToEnriched(msPayload, cleanCode, cityId, searchUrl);
    if (mapped) return mapped;
    return {
      productCode: cleanCode,
      title: `Товар ${cleanCode}`,
      productUrl: null,
      searchUrl,
      images: [],
      price: null,
      oldPrice: null,
      currency: 'UAH',
      measure: null,
      availability: null,
      brand: null,
      matchStatus: 'not_found',
      fetchedAt: Date.now(),
      cityId,
    };
  } catch (err) {
    if (err instanceof ViyarHttpError && (err.status === 429 || err.status >= 500)) {
      throw err;
    }
  }

  // 3. Fallback: HTML search page parsing
  return fallbackHtmlSearch(cleanCode, cityId, searchUrl);
}
