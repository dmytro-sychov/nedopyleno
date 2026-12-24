import { DEFAULT_SETTINGS, type ExtensionSettings } from '../types/models';

const STORAGE_KEY = 'nedopyleno_settings';

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

export async function loadSettings(): Promise<ExtensionSettings> {
  if (hasChromeStorage()) {
    const res = await chrome.storage.local.get(STORAGE_KEY);
    const saved = res[STORAGE_KEY] as Partial<ExtensionSettings> | undefined;
    return { ...DEFAULT_SETTINGS, ...saved };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<ExtensionSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(next: ExtensionSettings): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in non-extension dev mode
  }
}
