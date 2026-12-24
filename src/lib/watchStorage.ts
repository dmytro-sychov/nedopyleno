import {
  DEFAULT_WATCH_SCHEDULE,
  type RemnantWatch,
  type WatchScheduleConfig,
} from '../types/models';

const KEY_WATCHES = 'nedopyleno_watches';
const KEY_SCHEDULE = 'nedopyleno_watch_schedule';
const KEY_NOTIFIED = 'nedopyleno_watch_notified';
const KEY_PENDING_WATCH = 'nedopyleno_pending_watch';

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

async function getRaw<T>(key: string, fallback: T): Promise<T> {
  if (hasChromeStorage()) {
    const res = await chrome.storage.local.get(key);
    return (res[key] as T | undefined) ?? fallback;
  }
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function setRaw(key: string, value: unknown): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [key]: value });
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in non-extension dev mode
  }
}

export async function loadWatches(): Promise<RemnantWatch[]> {
  const list = await getRaw<RemnantWatch[]>(KEY_WATCHES, []);
  return Array.isArray(list) ? list : [];
}

export async function saveWatches(watches: RemnantWatch[]): Promise<void> {
  await setRaw(KEY_WATCHES, watches);
}

export async function loadWatchSchedule(): Promise<WatchScheduleConfig> {
  const saved = await getRaw<Partial<WatchScheduleConfig>>(KEY_SCHEDULE, {});
  return { ...DEFAULT_WATCH_SCHEDULE, ...saved };
}

export async function saveWatchSchedule(schedule: WatchScheduleConfig): Promise<void> {
  await setRaw(KEY_SCHEDULE, schedule);
}

export async function loadNotifiedKeys(): Promise<string[]> {
  const list = await getRaw<string[]>(KEY_NOTIFIED, []);
  return Array.isArray(list) ? list : [];
}

export async function saveNotifiedKeys(keys: string[]): Promise<void> {
  await setRaw(KEY_NOTIFIED, keys.slice(0, 5000));
}

export async function setPendingWatchId(watchId: string | null): Promise<void> {
  await setRaw(KEY_PENDING_WATCH, watchId);
}

export async function consumePendingWatchId(): Promise<string | null> {
  const id = await getRaw<string | null>(KEY_PENDING_WATCH, null);
  if (id) {
    await setRaw(KEY_PENDING_WATCH, null);
  }
  return id;
}
