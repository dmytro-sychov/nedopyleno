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

function extractItemsArray(payload: unknown): Record<string, unknown>[] {
  if (!payload) return [];
  if (Array.isArray(payload)) {
    return payload.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  }
  if (typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  for (const key of ['items', 'products', 'results', 'data', 'hits', 'list']) {
    const val = obj[key];
    if (Array.isArray(val)) {
      return val.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
    }
    if (val && typeof val === 'object') {
      const nested = extractItemsArray(val);
      if (nested.length > 0) return nested;
    }
  }
  return [];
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

  return {
    productCode: code,
    title: title.trim(),
    productUrl: toProductPageUrl(slug),
    searchUrl,
    images: extractImages(item),
    price: parseNumericPrice(item.price),
    oldPrice: parseNumericPrice(item.oldprice ?? item.old_price),
    currency: typeof item.currency === 'string' && item.currency ? item.currency : 'UAH',
    measure: extractMeasure(item),
    availability:
      typeof item.availability_status_type === 'string'
        ? item.availability_status_type
        : null,
    brand: typeof item.brand === 'string' ? item.brand : null,
    matchStatus: isExact ? 'exact' : 'fuzzy',
    fetchedAt: Date.now(),
    cityId,
  };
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
    const items = extractItemsArray(catalogPayload);
    if (items.length > 0) {
      const exact = items.find(
        (it) => String(it.product_code ?? it.code ?? '').trim() === cleanCode,
      );
      const chosen = exact ?? items[0];
      return mapCatalogItem(chosen, cleanCode, cityId, searchUrl, Boolean(exact));
    }
  } catch (err) {
    if (err instanceof ViyarHttpError && (err.status === 429 || err.status >= 500)) {
      throw err;
    }
  }

  // 2. Secondary: multisearch endpoint
  try {
    const msPath = `/apiNew/multisearch/search?query=${encodeURIComponent(cleanCode)}&uid=${encodeURIComponent(getAnonUid())}&lang=uk&categories=0&limit=5&offset=0&fields=true&location=${encodeURIComponent(cityKey)}`;
    const msPayload = await signedViyarGet<unknown>(msPath);
    const items = extractItemsArray(msPayload);
    if (items.length > 0) {
      const exact = items.find(
        (it) => String(it.product_code ?? it.code ?? it.sku ?? '').trim() === cleanCode,
      );
      const chosen = exact ?? items[0];
      return mapCatalogItem(chosen, cleanCode, cityId, searchUrl, Boolean(exact));
    }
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
