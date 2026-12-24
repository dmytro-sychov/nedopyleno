import type {
  AcquireRemnantsResponse,
  ActiveCityResponse,
  WatchCheckResult,
  WorkbookRecord,
} from '../types/models';
import { getLatestWorkbook, clearEnrichedProducts, saveWorkbook } from '../lib/db';
import { parseRemnantsWorkbook } from '../lib/excelParser';
import { evaluateWatches } from '../lib/watchMatcher';
import {
  loadNotifiedKeys,
  loadWatches,
  loadWatchSchedule,
  saveNotifiedKeys,
  saveWatches,
  saveWatchSchedule,
  setPendingWatchId,
} from '../lib/watchStorage';

const VIYAR_HOME_URL = 'https://viyar.ua/ua/';
const VIEWER_PATH = 'viewer.html';
const WATCH_ALARM_NAME = 'nedopyleno_watch_check';

async function openOrFocusViewerTab(): Promise<void> {
  const viewerUrl = chrome.runtime.getURL(VIEWER_PATH);
  const existing = await chrome.tabs.query({ url: `${viewerUrl}*` });
  if (existing.length > 0 && existing[0].id !== undefined) {
    const tab = existing[0];
    await chrome.tabs.update(tab.id!, { active: true });
    if (tab.windowId !== undefined) {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    return;
  }
  await chrome.tabs.create({ url: viewerUrl, active: true });
}

function waitForTabComplete(tabId: number, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      reject(new Error('Час очікування завантаження сторінки viyar.ua вичерпано.'));
    }, timeoutMs);

    const onUpdated = (updatedTabId: number, info: chrome.tabs.TabChangeInfo) => {
      if (updatedTabId === tabId && info.status === 'complete' && !settled) {
        settled = true;
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve();
      }
    };

    chrome.tabs.onUpdated.addListener(onUpdated);

    // Check if already complete before listener attached
    chrome.tabs.get(tabId).then((t) => {
      if (t.status === 'complete' && !settled) {
        settled = true;
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve();
      }
    }).catch(() => {
      // Ignore; onUpdated or timeout will handle
    });
  });
}

/**
 * Self-contained function executed inside the viyar.ua MAIN world so it
 * inherits the user's active city cookies, localStorage, and session.
 */
async function acquireViyarRemnantsInPage(): Promise<AcquireRemnantsResponse> {
  const DEFAULT_CITY_ID = '67d2fa32a2f1420664e13d8a';

  const getCookie = (name: string): string | null => {
    const prefix = `${name}=`;
    for (const part of document.cookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
    return null;
  };

  const hexToBytes = (hex: string): Uint8Array => {
    const clean = hex.trim();
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i += 1) {
      out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  };

  const bytesToHex = (bytes: Uint8Array): string => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 1) {
      s += bytes[i].toString(16).padStart(2, '0');
    }
    return s;
  };

  const base64ToBytes = (b64: string): Uint8Array => {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  };

  const extractXlsxUrl = (payload: unknown): string | null => {
    if (typeof payload === 'string') {
      if (payload.includes('.xlsx')) return payload;
      return null;
    }
    if (!payload || typeof payload !== 'object') return null;
    const obj = payload as Record<string, unknown>;
    for (const key of ['url', 'link', 'file_url', 'fileUrl', 'href', 'download_url', 'data']) {
      const candidate = extractXlsxUrl(obj[key]);
      if (candidate) return candidate;
    }
    for (const val of Object.values(obj)) {
      const candidate = extractXlsxUrl(val);
      if (candidate) return candidate;
    }
    return null;
  };

  const filenameFromUrl = (urlStr: string): string => {
    try {
      const u = new URL(urlStr);
      const last = u.pathname.split('/').pop() || 'remnants.xlsx';
      return decodeURIComponent(last);
    } catch {
      return 'remnants.xlsx';
    }
  };

  let cityId = getCookie('selectedCity') || DEFAULT_CITY_ID;
  let cityKey = getCookie('filial') || 'KYIV';
  let cityName = '';

  // Primary path: use Viyar's HMAC-signed /apiNew/remnants/report/<cityId>
  try {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const bootRes = await fetch('/__hmac/bootstrap', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!bootRes.ok) throw new Error(`bootstrap ${bootRes.status}`);
    const boot = (await bootRes.json()) as { secret: string; now?: number };
    const skew = typeof boot.now === 'number' ? boot.now - Date.now() : 0;

    const rawSecret = hexToBytes(boot.secret);
    const baseKey = await crypto.subtle.importKey(
      'raw',
      rawSecret.buffer as ArrayBuffer,
      'HKDF',
      false,
      ['deriveKey'],
    );
    const sigKey = await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode('viyar:hmac:sig:v1') },
      baseKey,
      { name: 'HMAC', hash: 'SHA-256', length: 256 },
      false,
      ['sign'],
    );
    const encKey = await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: enc.encode('viyar:hmac:enc:v1') },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    );

    const signedGet = async (pathWithSearch: string): Promise<unknown> => {
      const url = new URL(pathWithSearch, window.location.origin);
      const ts = Date.now() + skew;
      const nonce = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
      const emptyHash = bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(0))));
      const msg = ['GET', url.pathname + url.search, emptyHash, String(ts), nonce].join('\n');
      const sig = bytesToHex(new Uint8Array(await crypto.subtle.sign('HMAC', sigKey, enc.encode(msg))));
      const res = await fetch(url.toString(), {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          'x-sig-ts': String(ts),
          'x-sig-nonce': nonce,
          'x-sig': sig,
        },
      });
      if (!res.ok) throw new Error(`${url.pathname} ${res.status}`);
      const json = (await res.json()) as { v?: number; iv?: string; data?: string };
      if (json && typeof json.iv === 'string' && typeof json.data === 'string') {
        const pt = await crypto.subtle.decrypt(
          {
            name: 'AES-GCM',
            iv: hexToBytes(json.iv).buffer as ArrayBuffer,
            additionalData: enc.encode(url.pathname),
          },
          encKey,
          base64ToBytes(json.data).buffer as ArrayBuffer,
        );
        return JSON.parse(dec.decode(pt));
      }
      return json;
    };

    try {
      const citiesRaw = (await signedGet('/apiNew/locations/cities/site-visible?lang=uk')) as
        | Array<Record<string, unknown>>
        | { data?: Array<Record<string, unknown>> };
      const cities = Array.isArray(citiesRaw) ? citiesRaw : citiesRaw?.data ?? [];
      const matched = cities.find((c) => String(c._id ?? c.id ?? '') === cityId);
      if (matched) {
        cityName = String(matched.name ?? matched.title ?? '');
        const extra = matched.extra_data as Record<string, unknown> | undefined;
        if (extra?.city_key) cityKey = String(extra.city_key);
      }
    } catch {
      // Non-fatal: city name is optional
    }

    const reportPayload = await signedGet(`/apiNew/remnants/report/${encodeURIComponent(cityId)}`);
    const xlsxUrl = extractXlsxUrl(reportPayload);
    if (xlsxUrl) {
      return {
        ok: true,
        xlsxUrl,
        cityId,
        cityKey,
        cityName,
        filename: filenameFromUrl(xlsxUrl),
      };
    }
  } catch {
    // Fall through to DOM button click fallback
  }

  // Fallback path: click the footer button and intercept the download URL
  const btn = document.querySelector<HTMLButtonElement>('button[data-gtm-param="stock_price_list"]');
  if (!btn) {
    return {
      ok: false,
      error: 'Не вдалося знайти кнопку «Прайс залишків» або отримати посилання на файл.',
    };
  }

  const origAnchorClick = HTMLAnchorElement.prototype.click;
  const origWindowOpen = window.open;
  let capturedUrl: string | null = null;

  try {
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(resolve, 8000);

      HTMLAnchorElement.prototype.click = function interceptedClick(this: HTMLAnchorElement) {
        if (this.href && this.href.includes('.xlsx')) {
          capturedUrl = this.href;
          clearTimeout(timeout);
          resolve();
          return;
        }
        return origAnchorClick.apply(this);
      };

      window.open = function interceptedOpen(url?: string | URL) {
        if (url && String(url).includes('.xlsx')) {
          capturedUrl = String(url);
          clearTimeout(timeout);
          resolve();
          return null;
        }
        return origWindowOpen.apply(window, arguments as unknown as Parameters<typeof window.open>);
      };

      btn.click();
    });
  } finally {
    HTMLAnchorElement.prototype.click = origAnchorClick;
    window.open = origWindowOpen;
  }

  if (!capturedUrl) {
    return {
      ok: false,
      error: 'Не вдалося перехопити посилання на .xlsx після натискання «Прайс залишків».',
    };
  }

  return {
    ok: true,
    xlsxUrl: capturedUrl,
    cityId,
    cityKey,
    cityName,
    filename: filenameFromUrl(capturedUrl),
  };
}

function readActiveCityInPage(): { cityId: string | null; cityKey: string | null } {
  const getCookie = (name: string): string | null => {
    const prefix = `${name}=`;
    for (const part of document.cookie.split(';')) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
    return null;
  };
  return {
    cityId: getCookie('selectedCity'),
    cityKey: getCookie('filial'),
  };
}

async function findBestViyarTab(): Promise<chrome.tabs.Tab | undefined> {
  const tabs = await chrome.tabs.query({ url: 'https://viyar.ua/*' });
  if (tabs.length === 0) return undefined;
  return tabs.slice().sort((a, b) => {
    if (Boolean(a.active) !== Boolean(b.active)) return a.active ? -1 : 1;
    return (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0);
  })[0];
}

async function handleGetActiveCity(): Promise<ActiveCityResponse> {
  try {
    const tab = await findBestViyarTab();
    if (!tab?.id) {
      return { ok: true, cityId: null, cityKey: null };
    }
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: readActiveCityInPage,
    });
    const res = results[0]?.result as { cityId: string | null; cityKey: string | null } | undefined;
    return {
      ok: true,
      cityId: res?.cityId ?? null,
      cityKey: res?.cityKey ?? null,
    };
  } catch {
    return { ok: false, cityId: null, cityKey: null };
  }
}

async function handleAcquireRemnantsMeta(): Promise<AcquireRemnantsResponse> {
  const bestTab = await findBestViyarTab();
  let tabId: number | undefined = bestTab?.id;
  let createdTempTab = false;

  try {
    if (tabId === undefined) {
      const created = await chrome.tabs.create({ url: VIYAR_HOME_URL, active: false });
      tabId = created.id;
      createdTempTab = true;
      if (tabId === undefined) {
        return { ok: false, error: 'Не вдалося створити фонову вкладку viyar.ua.' };
      }
      await waitForTabComplete(tabId);
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: acquireViyarRemnantsInPage,
    });

    const payload = results[0]?.result as AcquireRemnantsResponse | undefined;
    if (!payload) {
      return { ok: false, error: 'Скрипт на сторінці viyar.ua не повернув результат.' };
    }
    return payload;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Помилка отримання файлу з viyar.ua: ${message}` };
  } finally {
    if (createdTempTab && tabId !== undefined) {
      try {
        await chrome.tabs.remove(tabId);
      } catch {
        // Tab may already be closed
      }
    }
  }
}

async function syncWatchAlarm(): Promise<{
  scheduledTime: number | null;
  periodInMinutes: number | null;
}> {
  const [schedule, watches] = await Promise.all([loadWatchSchedule(), loadWatches()]);
  const hasEnabledWatch = watches.some((w) => w.enabled);

  if (schedule.enabled && hasEnabledWatch) {
    const periodInMinutes = Math.max(1, schedule.intervalMinutes || 360);
    const existing = await chrome.alarms.get(WATCH_ALARM_NAME);
    if (existing && existing.periodInMinutes === periodInMinutes) {
      return {
        scheduledTime: existing.scheduledTime,
        periodInMinutes: existing.periodInMinutes ?? periodInMinutes,
      };
    }
    await chrome.alarms.create(WATCH_ALARM_NAME, {
      delayInMinutes: periodInMinutes,
      periodInMinutes,
    });
    const created = await chrome.alarms.get(WATCH_ALARM_NAME);
    return {
      scheduledTime: created?.scheduledTime ?? Date.now() + periodInMinutes * 60_000,
      periodInMinutes,
    };
  }

  await chrome.alarms.clear(WATCH_ALARM_NAME);
  return { scheduledTime: null, periodInMinutes: null };
}

async function runWatchCheck(options: { notifyAllMatches?: boolean } = {}): Promise<WatchCheckResult> {
  const checkedAt = Date.now();
  const [watches, schedule, notifiedKeys] = await Promise.all([
    loadWatches(),
    loadWatchSchedule(),
    loadNotifiedKeys(),
  ]);

  const enabledWatches = watches.filter((w) => w.enabled);
  if (enabledWatches.length === 0) {
    await saveWatchSchedule({ ...schedule, lastCheckedAt: checkedAt, lastError: null });
    return { ok: true, checkedAt, totalNewMatches: 0, matchedWatches: [] };
  }

  try {
    const meta = await handleAcquireRemnantsMeta();
    if (!meta.ok) {
      throw new Error(meta.error);
    }

    const res = await fetch(meta.xlsxUrl, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`Помилка завантаження .xlsx (${res.status})`);
    }
    const buffer = await res.arrayBuffer();
    const parsed = parseRemnantsWorkbook(buffer);

    const prevWb = await getLatestWorkbook();
    if (prevWb?.cityId && meta.cityId && prevWb.cityId !== meta.cityId) {
      await clearEnrichedProducts();
    }

    const record: WorkbookRecord = {
      id: 'latest',
      fetchedAt: checkedAt,
      source: 'auto',
      filename: meta.filename,
      cityId: meta.cityId,
      cityKey: meta.cityKey,
      cityName: meta.cityName,
      sheetNames: parsed.sheetNames,
      rows: parsed.rows,
    };
    await saveWorkbook(record);

    const { results, activeKeys } = evaluateWatches(
      parsed.rows,
      watches,
      new Set(notifiedKeys),
    );

    const resultById = new Map(results.map((r) => [r.watch.id, r]));
    const updatedWatches = watches.map((w) => {
      const r = resultById.get(w.id);
      if (!r) return w;
      return {
        ...w,
        lastMatchedCount: r.matches.length,
        lastMatchedAt: r.matches.length > 0 ? checkedAt : w.lastMatchedAt,
      };
    });

    const latestSchedule = await loadWatchSchedule();
    await Promise.all([
      saveWatches(updatedWatches),
      saveNotifiedKeys(activeKeys),
      saveWatchSchedule({ ...latestSchedule, lastCheckedAt: checkedAt, lastError: null }),
    ]);

    let totalNewMatches = 0;
    const matchedWatches: WatchCheckResult['matchedWatches'] = [];
    const iconUrl = chrome.runtime.getURL('icons/icon-128.png');

    for (const item of results) {
      matchedWatches.push({
        watchId: item.watch.id,
        matchCount: item.matches.length,
        newCount: item.newMatches.length,
      });
      totalNewMatches += item.newMatches.length;

      const toNotify = options.notifyAllMatches ? item.matches : item.newMatches;
      if (toNotify.length > 0) {
        const first = toNotify[0];
        const titleLabel = item.watch.label.trim() || item.watch.query.trim() || 'Залишок ВіЯр';
        const suffix = toNotify.length > 1 ? ` (+ ще ${toNotify.length - 1})` : '';
        await chrome.notifications.create(`watch:${item.watch.id}:${checkedAt}`, {
          type: 'basic',
          iconUrl,
          title: `Знайдено: ${titleLabel}`,
          message: `${first.name} (${first.dimensionsLabel})${suffix}`,
        });
      }
    }

    return { ok: true, checkedAt, totalNewMatches, matchedWatches };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    const latestSchedule = await loadWatchSchedule();
    await saveWatchSchedule({ ...latestSchedule, lastCheckedAt: checkedAt, lastError: error });
    return { ok: false, checkedAt, totalNewMatches: 0, matchedWatches: [], error };
  }
}

chrome.action.onClicked.addListener(() => {
  void openOrFocusViewerTab();
});

chrome.runtime.onInstalled.addListener(() => {
  void syncWatchAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  void syncWatchAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === WATCH_ALARM_NAME) {
    void runWatchCheck();
  }
});

chrome.notifications.onClicked.addListener((notificationId) => {
  void (async () => {
    try {
      await chrome.notifications.clear(notificationId);
    } catch {
      // Ignore clear errors
    }
    const parts = notificationId.split(':');
    const watchId = parts[0] === 'watch' ? parts[1] : null;
    if (watchId) {
      await setPendingWatchId(watchId);
    }
    await openOrFocusViewerTab();
    if (watchId) {
      try {
        await chrome.runtime.sendMessage({ type: 'APPLY_WATCH_FILTER', watchId });
      } catch {
        // Viewer tab will pick up pendingWatchId on mount
      }
    }
  })();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'ACQUIRE_REMNANTS_META') {
    (async () => {
      const result = await handleAcquireRemnantsMeta();
      sendResponse(result);
    })();
    return true;
  }
  if (message?.type === 'GET_ACTIVE_CITY') {
    (async () => {
      const result = await handleGetActiveCity();
      sendResponse(result);
    })();
    return true;
  }
  if (message?.type === 'SYNC_WATCH_ALARM') {
    (async () => {
      const alarmState = await syncWatchAlarm();
      sendResponse({ ok: true, ...alarmState });
    })();
    return true;
  }
  if (message?.type === 'GET_WATCH_ALARM_STATE') {
    (async () => {
      const alarm = await chrome.alarms.get(WATCH_ALARM_NAME);
      sendResponse({
        ok: true,
        scheduledTime: alarm?.scheduledTime ?? null,
        periodInMinutes: alarm?.periodInMinutes ?? null,
      });
    })();
    return true;
  }
  if (message?.type === 'RUN_WATCH_CHECK_NOW') {
    (async () => {
      const result = await runWatchCheck({ notifyAllMatches: true });
      sendResponse(result);
    })();
    return true;
  }
  return false;
});
