import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  DEFAULT_WATCH_SCHEDULE,
  type AcquireRemnantsResponse,
  type ActiveCityResponse,
  type EnrichedProduct,
  type ExtensionSettings,
  type ProductGroup,
  type RemnantWatch,
  type WatchCheckResult,
  type WatchScheduleConfig,
  type WorkbookRecord,
} from '../types/models';
import {
  clearAllData,
  clearEnrichedProducts,
  getAllEnrichedProducts,
  getLatestWorkbook,
  getStorageStats,
  saveWorkbook,
} from '../lib/db';
import { loadSettings, saveSettings } from '../lib/settings';
import {
  consumePendingWatchId,
  loadWatches,
  loadWatchSchedule,
  saveWatches,
  saveWatchSchedule,
} from '../lib/watchStorage';
import { groupRemnantsByProduct } from '../lib/excelParser';
import { EnrichmentQueue, type BulkEnrichmentState } from '../lib/enrichmentQueue';
import { computeSavingsPercent, convertSitePriceToExcelUnit } from '../lib/pricing';
import { filterGroupBySize, parseSizeFilterInput } from '../lib/sizeFilter';
import type { ParseWorkerResponse } from '../workers/excelParser.worker';
import { Header } from './components/Header';
import { SheetTabs } from './components/SheetTabs';
import { FilterBar, type FilterState } from './components/FilterBar';
import { BulkProgressBar } from './components/BulkProgressBar';
import { ProductCard } from './components/ProductCard';
import { Pagination } from './components/Pagination';
import { EmptyState } from './components/EmptyState';
import { SettingsModal } from './components/SettingsModal';
import { WatchlistModal } from './components/WatchlistModal';

const ALL_SHEETS_TAB = '__ALL__';

const INITIAL_FILTERS: FilterState = {
  query: '',
  section: '',
  brand: '',
  thickness: '',
  enrichment: 'all',
  sort: 'default',
  sizeMode: 'min',
  minLength: '',
  minWidth: '',
  minArea: '',
};

function parseInWorker(buffer: ArrayBuffer): Promise<{ sheetNames: string[]; rows: WorkbookRecord['rows'] }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/excelParser.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (e: MessageEvent<ParseWorkerResponse>) => {
      worker.terminate();
      if (e.data.ok) {
        resolve({ sheetNames: e.data.sheetNames, rows: e.data.rows });
      } else {
        reject(new Error(e.data.error));
      }
    };
    worker.onerror = (err) => {
      worker.terminate();
      reject(new Error(err.message || 'Помилка розбору Excel у Web Worker'));
    };
    worker.postMessage({ buffer }, [buffer]);
  });
}

export function App() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [workbook, setWorkbook] = useState<WorkbookRecord | null>(null);
  const [enrichedMap, setEnrichedMap] = useState<Record<string, EnrichedProduct>>({});
  const [loadingCodes, setLoadingCodes] = useState<Set<string>>(new Set());
  const [bulkState, setBulkState] = useState<BulkEnrichmentState>({
    status: 'idle',
    total: 0,
    completed: 0,
    failed: 0,
  });

  const [activeTab, setActiveTab] = useState<string>(ALL_SHEETS_TAB);
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [isAcquiring, setIsAcquiring] = useState(false);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [watches, setWatches] = useState<RemnantWatch[]>([]);
  const [watchSchedule, setWatchSchedule] = useState<WatchScheduleConfig>(DEFAULT_WATCH_SCHEDULE);
  const [nextAlarmAt, setNextAlarmAt] = useState<number | null>(null);
  const [isCheckingWatches, setIsCheckingWatches] = useState(false);
  const [watchCheckMsg, setWatchCheckMsg] = useState<string | null>(null);
  const [storageStats, setStorageStats] = useState({
    rowCount: 0,
    enrichedCount: 0,
    workbookFetchedAt: null as number | null,
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<EnrichmentQueue | null>(null);
  const workbookRef = useRef<WorkbookRecord | null>(null);
  const isAcquiringRef = useRef(false);
  const lastCityCheckRef = useRef(0);

  workbookRef.current = workbook;
  isAcquiringRef.current = isAcquiring;

  if (!queueRef.current) {
    queueRef.current = new EnrichmentQueue({
      concurrency: settings.enrichmentConcurrency,
      onProduct: (product) => {
        setEnrichedMap((prev) => ({ ...prev, [product.productCode]: product }));
      },
      onLoadingChange: (next) => setLoadingCodes(next),
      onBulkChange: (next) => setBulkState(next),
    });
  }

  // Apply theme attribute to :root
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', settings.theme);
    }
  }, [settings.theme]);

  const refreshStats = useCallback(async () => {
    const stats = await getStorageStats();
    setStorageStats(stats);
  }, []);

  useEffect(() => {
    if (settingsOpen) {
      void refreshStats();
    }
  }, [settingsOpen, refreshStats]);

  const handleParsedBuffer = useCallback(
    async (
      buffer: ArrayBuffer,
      meta: { source: 'auto' | 'manual'; filename: string; cityId: string; cityKey: string; cityName: string },
    ) => {
      const parsed = await parseInWorker(buffer);
      const prevCityId = workbookRef.current?.cityId;
      if (prevCityId && meta.cityId && prevCityId !== meta.cityId) {
        queueRef.current?.clearAll();
        await clearEnrichedProducts();
        setEnrichedMap({});
      }
      const record: WorkbookRecord = {
        id: 'latest',
        fetchedAt: Date.now(),
        source: meta.source,
        filename: meta.filename,
        cityId: meta.cityId,
        cityKey: meta.cityKey,
        cityName: meta.cityName,
        sheetNames: parsed.sheetNames,
        rows: parsed.rows,
      };
      await saveWorkbook(record);
      setWorkbook(record);
      setActiveTab(ALL_SHEETS_TAB);
      setFilters(INITIAL_FILTERS);
      setPage(1);
      queueRef.current?.setContext({
        cityId: record.cityId,
        cityKey: record.cityKey,
        concurrency: settings.enrichmentConcurrency,
      });
    },
    [settings.enrichmentConcurrency],
  );

  const handleAcquireAuto = useCallback(async () => {
    setErrorBanner(null);
    setIsAcquiring(true);
    try {
      if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
        throw new Error('Автоматичне завантаження доступне лише всередині розширення Chrome.');
      }

      const meta = (await chrome.runtime.sendMessage({
        type: 'ACQUIRE_REMNANTS_META',
      })) as AcquireRemnantsResponse | undefined;

      if (!meta || !meta.ok) {
        throw new Error(meta?.error || 'Не вдалося отримати посилання на файл залишків.');
      }

      const res = await fetch(meta.xlsxUrl, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Помилка завантаження .xlsx (${res.status})`);
      }
      const buffer = await res.arrayBuffer();
      await handleParsedBuffer(buffer, {
        source: 'auto',
        filename: meta.filename,
        cityId: meta.cityId,
        cityKey: meta.cityKey,
        cityName: meta.cityName,
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
    } finally {
      setIsAcquiring(false);
      setInfoBanner(null);
    }
  }, [handleParsedBuffer]);

  const checkActiveCityAndSync = useCallback(
    async (targetWb: WorkbookRecord | null) => {
      if (!targetWb || targetWb.source === 'manual' || isAcquiringRef.current) return;
      if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
      const now = Date.now();
      if (now - lastCityCheckRef.current < 2000) return;
      lastCityCheckRef.current = now;

      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'GET_ACTIVE_CITY',
        })) as ActiveCityResponse | undefined;

        if (res?.ok && res.cityId && targetWb.cityId && res.cityId !== targetWb.cityId) {
          setInfoBanner('Виявлено зміну міста на viyar.ua — оновлення прайсу залишків…');
          await handleAcquireAuto();
        }
      } catch {
        // Non-fatal: ignore transient messaging errors
      }
    },
    [handleAcquireAuto],
  );

  const applyWatchToFilters = useCallback((watch: RemnantWatch) => {
    setActiveTab(ALL_SHEETS_TAB);
    setFilters({
      ...INITIAL_FILTERS,
      query: watch.query,
      brand: watch.brand,
      thickness: watch.thickness !== null ? String(watch.thickness) : '',
      sizeMode: watch.sizeMode,
      minLength: watch.lengthMm !== null ? String(watch.lengthMm) : '',
      minWidth: watch.widthMm !== null ? String(watch.widthMm) : '',
      minArea: watch.areaSqm !== null ? String(watch.areaSqm) : '',
    });
    setPage(1);
    setWatchlistOpen(false);
  }, []);

  // Initial load from storage & IndexedDB
  useEffect(() => {
    (async () => {
      const [loadedSettings, savedWb, savedProducts, loadedWatches, loadedSchedule, pendingWatchId] =
        await Promise.all([
          loadSettings(),
          getLatestWorkbook(),
          getAllEnrichedProducts(),
          loadWatches(),
          loadWatchSchedule(),
          consumePendingWatchId(),
        ]);
      setSettings(loadedSettings);
      setEnrichedMap(savedProducts);
      setWatches(loadedWatches);
      setWatchSchedule(loadedSchedule);
      if (pendingWatchId) {
        const match = loadedWatches.find((w) => w.id === pendingWatchId);
        if (match) applyWatchToFilters(match);
      }
      if (savedWb) {
        setWorkbook(savedWb);
        queueRef.current?.setContext({
          cityId: savedWb.cityId,
          cityKey: savedWb.cityKey,
          concurrency: loadedSettings.enrichmentConcurrency,
        });
        void checkActiveCityAndSync(savedWb);
      }
    })();
  }, [checkActiveCityAndSync, applyWatchToFilters]);

  const refreshWatchState = useCallback(async () => {
    const [latestWatches, latestSchedule] = await Promise.all([
      loadWatches(),
      loadWatchSchedule(),
    ]);
    setWatches(latestWatches);
    setWatchSchedule(latestSchedule);
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'GET_WATCH_ALARM_STATE',
        })) as { ok?: boolean; scheduledTime?: number | null } | undefined;
        setNextAlarmAt(res?.scheduledTime ?? null);
      } catch {
        setNextAlarmAt(null);
      }
    }
  }, []);

  useEffect(() => {
    if (watchlistOpen) {
      void refreshWatchState();
    }
  }, [watchlistOpen, refreshWatchState]);

  // Listen for background watch/schedule storage changes
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area !== 'local') return;
      if (changes.nedopyleno_watch_schedule || changes.nedopyleno_watches) {
        setWatchCheckMsg(null);
        void refreshWatchState();
        void (async () => {
          const latestWb = await getLatestWorkbook();
          if (latestWb) setWorkbook(latestWb);
        })();
      }
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, [refreshWatchState]);

  // Listen for notification click filter commands from service worker
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;
    const onMsg = (msg: { type?: string; watchId?: string }) => {
      if (msg?.type === 'APPLY_WATCH_FILTER' && msg.watchId) {
        void (async () => {
          const [latestWb, latestWatches] = await Promise.all([
            getLatestWorkbook(),
            loadWatches(),
          ]);
          if (latestWb) setWorkbook(latestWb);
          setWatches(latestWatches);
          const match = latestWatches.find((w) => w.id === msg.watchId);
          if (match) applyWatchToFilters(match);
        })();
      }
    };
    chrome.runtime.onMessage.addListener(onMsg);
    return () => chrome.runtime.onMessage.removeListener(onMsg);
  }, [applyWatchToFilters]);

  // Re-check active city when returning to the viewer tab
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkActiveCityAndSync(workbookRef.current);
      }
    };
    const onFocus = () => {
      void checkActiveCityAndSync(workbookRef.current);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [checkActiveCityAndSync]);

  const handleLocalFile = useCallback(
    async (file: File) => {
      setErrorBanner(null);
      setIsAcquiring(true);
      try {
        const buffer = await file.arrayBuffer();
        await handleParsedBuffer(buffer, {
          source: 'manual',
          filename: file.name,
          cityId: workbook?.cityId ?? '',
          cityKey: workbook?.cityKey ?? '',
          cityName: workbook?.cityName ?? 'Локальний файл',
        });
      } catch (err) {
        setErrorBanner(
          `Не вдалося прочитати файл ${file.name}: ${err instanceof Error ? err.message : String(err)}`,
        );
      } finally {
        setIsAcquiring(false);
      }
    },
    [handleParsedBuffer, workbook?.cityId, workbook?.cityKey, workbook?.cityName],
  );

  // Sheet tabs with unique product counts
  const sheetTabs = useMemo(() => {
    if (!workbook) return [];
    const allGroups = groupRemnantsByProduct(workbook.rows, null);
    const tabs = [{ id: ALL_SHEETS_TAB, label: 'Усі', count: allGroups.length }];
    for (const name of workbook.sheetNames) {
      const count = groupRemnantsByProduct(workbook.rows, name).length;
      if (count > 0) {
        tabs.push({ id: name, label: name, count });
      }
    }
    return tabs;
  }, [workbook]);

  // Grouped products for current tab
  const tabGroups = useMemo(() => {
    if (!workbook) return [];
    return groupRemnantsByProduct(
      workbook.rows,
      activeTab === ALL_SHEETS_TAB ? null : activeTab,
    );
  }, [workbook, activeTab]);

  // Filter dropdown options derived from current tab
  const filterOptions = useMemo(() => {
    const sections = new Set<string>();
    const brands = new Set<string>();
    const thicknesses = new Set<number>();
    for (const g of tabGroups) {
      for (const s of g.sections) sections.add(s);
      brands.add(g.brand);
      for (const t of g.thicknesses) thicknesses.add(t);
    }
    return {
      sections: Array.from(sections).sort((a, b) => a.localeCompare(b, 'uk')),
      brands: Array.from(brands).sort((a, b) => a.localeCompare(b, 'uk')),
      thicknesses: Array.from(thicknesses).sort((a, b) => a - b),
    };
  }, [tabGroups]);

  // Apply search, filters, and sorting
  const filteredGroups = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    const thickNum = filters.thickness ? Number(filters.thickness) : null;
    const sizeFilter = parseSizeFilterInput(filters);

    const result: ProductGroup[] = [];
    for (const rawGroup of tabGroups) {
      const g = filterGroupBySize(rawGroup, sizeFilter);
      if (!g) continue;

      if (filters.section && !g.sections.includes(filters.section)) continue;
      if (filters.brand && g.brand !== filters.brand) continue;
      if (thickNum !== null && !g.thicknesses.includes(thickNum)) continue;

      const enriched = enrichedMap[g.productCode];
      if (filters.enrichment === 'enriched' && (!enriched || enriched.matchStatus === 'error')) {
        continue;
      }
      if (filters.enrichment === 'pending' && enriched) continue;
      if (filters.enrichment === 'fuzzy' && enriched?.matchStatus !== 'fuzzy') continue;
      if (filters.enrichment === 'not_found' && enriched?.matchStatus !== 'not_found') {
        continue;
      }

      if (q) {
        const inCode = g.productCode.toLowerCase().includes(q);
        const inName = g.name.toLowerCase().includes(q);
        const inChars = g.remnants.some((r) => r.characteristicRaw.toLowerCase().includes(q));
        if (!inCode && !inName && !inChars) continue;
      }

      result.push(g);
    }

    const numCmp = (a: number | null | undefined, b: number | null | undefined, asc: boolean) => {
      if (a === null || a === undefined) return 1;
      if (b === null || b === undefined) return -1;
      return asc ? a - b : b - a;
    };

    if (filters.sort !== 'default') {
      result.sort((a: ProductGroup, b: ProductGroup) => {
        switch (filters.sort) {
          case 'excel_price_asc':
            return numCmp(a.minPrice, b.minPrice, true);
          case 'excel_price_desc':
            return numCmp(a.minPrice, b.minPrice, false);
          case 'unit_price_asc':
            return numCmp(a.minUnitPrice, b.minUnitPrice, true);
          case 'unit_price_desc':
            return numCmp(a.minUnitPrice, b.minUnitPrice, false);
          case 'site_price_asc':
            return numCmp(
              convertSitePriceToExcelUnit(a, enrichedMap[a.productCode])?.unitPrice ??
                enrichedMap[a.productCode]?.price,
              convertSitePriceToExcelUnit(b, enrichedMap[b.productCode])?.unitPrice ??
                enrichedMap[b.productCode]?.price,
              true,
            );
          case 'site_price_desc':
            return numCmp(
              convertSitePriceToExcelUnit(a, enrichedMap[a.productCode])?.unitPrice ??
                enrichedMap[a.productCode]?.price,
              convertSitePriceToExcelUnit(b, enrichedMap[b.productCode])?.unitPrice ??
                enrichedMap[b.productCode]?.price,
              false,
            );
          case 'savings_desc':
            return numCmp(
              computeSavingsPercent(a, enrichedMap[a.productCode]),
              computeSavingsPercent(b, enrichedMap[b.productCode]),
              false,
            );
          case 'pieces_desc':
            return b.totalPieces - a.totalPieces;
          default:
            return 0;
        }
      });
    }

    return result;
  }, [tabGroups, filters, enrichedMap]);

  const totalPages = Math.max(1, Math.ceil(filteredGroups.length / settings.pageSize));
  const safePage = Math.min(page, totalPages);

  const pageItems = useMemo(() => {
    const start = (safePage - 1) * settings.pageSize;
    return filteredGroups.slice(start, start + settings.pageSize);
  }, [filteredGroups, safePage, settings.pageSize]);

  // Lazy-enrich visible cards on current page when missing or TTL expired
  useEffect(() => {
    if (!workbook || pageItems.length === 0) return;
    const ttlMs = settings.cacheTtlHours * 3600 * 1000;
    const now = Date.now();
    const toFetch = pageItems
      .map((g) => g.productCode)
      .filter((code) => {
        const existing = enrichedMap[code];
        if (!existing) return true;
        if (existing.matchStatus === 'error') return false;
        return now - existing.fetchedAt > ttlMs;
      });
    if (toFetch.length > 0) {
      queueRef.current?.enqueueVisible(toFetch);
    }
  }, [workbook, pageItems, enrichedMap, settings.cacheTtlHours]);

  const handleSaveSettings = (next: ExtensionSettings) => {
    setSettings(next);
    setPage(1);
    queueRef.current?.setContext({ concurrency: next.enrichmentConcurrency });
    void saveSettings(next);
  };

  const handleCycleTheme = () => {
    const order: ExtensionSettings['theme'][] = ['system', 'light', 'dark'];
    const nextTheme = order[(order.indexOf(settings.theme) + 1) % order.length];
    handleSaveSettings({ ...settings, theme: nextTheme });
  };

  const syncAlarmState = async () => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'SYNC_WATCH_ALARM',
        })) as { ok?: boolean; scheduledTime?: number | null } | undefined;
        setNextAlarmAt(res?.scheduledTime ?? null);
      } catch {
        // Ignore transient messaging errors
      }
    }
  };

  const handleSaveWatches = async (next: RemnantWatch[]) => {
    setWatchCheckMsg(null);
    const addedFirstEnabled =
      watches.length === 0 && next.some((w) => w.enabled) && !watchSchedule.enabled;
    setWatches(next);
    await saveWatches(next);
    if (addedFirstEnabled) {
      const nextSchedule = { ...watchSchedule, enabled: true };
      setWatchSchedule(nextSchedule);
      await saveWatchSchedule(nextSchedule);
    }
    await syncAlarmState();
  };

  const handleSaveWatchSchedule = async (next: WatchScheduleConfig) => {
    setWatchCheckMsg(null);
    setWatchSchedule(next);
    await saveWatchSchedule(next);
    await syncAlarmState();
  };

  const handleRunWatchCheckNow = async () => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      setWatchCheckMsg('Фонова перевірка доступна лише всередині розширення Chrome.');
      return;
    }
    setIsCheckingWatches(true);
    setWatchCheckMsg(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'RUN_WATCH_CHECK_NOW',
      })) as WatchCheckResult | undefined;

      const [updatedWb, updatedWatches, updatedSchedule, updatedProducts] = await Promise.all([
        getLatestWorkbook(),
        loadWatches(),
        loadWatchSchedule(),
        getAllEnrichedProducts(),
      ]);
      if (updatedWb) setWorkbook(updatedWb);
      setWatches(updatedWatches);
      setWatchSchedule(updatedSchedule);
      setEnrichedMap(updatedProducts);

      if (res?.ok) {
        const totalMatches = res.matchedWatches.reduce((a, m) => a + m.matchCount, 0);
        setWatchCheckMsg(`Перевірено: знайдено ${totalMatches} збігів.`);
      } else {
        setWatchCheckMsg(res?.error || 'Не вдалося виконати перевірку.');
      }
    } catch (err) {
      setWatchCheckMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsCheckingWatches(false);
    }
  };

  return (
    <div className="app-shell">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleLocalFile(file);
          e.target.value = '';
        }}
      />

      <Header
        workbook={workbook}
        isAcquiring={isAcquiring}
        isBulkRunning={bulkState.status !== 'idle'}
        theme={settings.theme}
        activeWatchCount={watches.filter((w) => w.enabled).length}
        onReloadExcel={() => void handleAcquireAuto()}
        onPickLocalFile={() => fileInputRef.current?.click()}
        onEnrichSheet={() =>
          queueRef.current?.startBulk(filteredGroups.map((g) => g.productCode))
        }
        onOpenWatchlist={() => setWatchlistOpen(true)}
        onCycleTheme={handleCycleTheme}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {infoBanner && (
        <div className="status-banner" role="status" aria-live="polite">
          <span>{infoBanner}</span>
        </div>
      )}

      {errorBanner && (
        <div className="status-banner error" role="alert">
          <span>{errorBanner}</span>
          <button type="button" className="btn btn-sm" onClick={() => setErrorBanner(null)}>
            Закрити
          </button>
        </div>
      )}

      <BulkProgressBar
        state={bulkState}
        onPause={() => queueRef.current?.pauseBulk()}
        onResume={() => queueRef.current?.resumeBulk()}
        onCancel={() => queueRef.current?.cancelBulk()}
      />

      {!workbook ? (
        <EmptyState
          isAcquiring={isAcquiring}
          onAcquireAuto={() => void handleAcquireAuto()}
          onPickLocalFile={() => fileInputRef.current?.click()}
          onDropFile={(file) => void handleLocalFile(file)}
        />
      ) : (
        <>
          <SheetTabs
            tabs={sheetTabs}
            activeTab={activeTab}
            onSelect={(id) => {
              setActiveTab(id);
              setPage(1);
            }}
          />

          <FilterBar
            filters={filters}
            sections={filterOptions.sections}
            brands={filterOptions.brands}
            thicknesses={filterOptions.thicknesses}
            onChange={(next) => {
              setFilters(next);
              setPage(1);
            }}
            onReset={() => {
              setFilters(INITIAL_FILTERS);
              setPage(1);
            }}
          />

          <div className="summary-strip">
            <span>
              Знайдено товарів: <strong>{filteredGroups.length}</strong> з {tabGroups.length}
            </span>
            <span>
              Усього шматків у вибірці:{' '}
              <strong>
                {filteredGroups.reduce((acc, g) => acc + g.totalPieces, 0)}
              </strong>
            </span>
          </div>

          {pageItems.length === 0 ? (
            <div className="empty-state">
              <p style={{ margin: 0 }}>За вибраними фільтрами товарів не знайдено.</p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setFilters(INITIAL_FILTERS);
                  setPage(1);
                }}
              >
                Скинути фільтри
              </button>
            </div>
          ) : (
            <main className="card-grid">
              {pageItems.map((group) => (
                <ProductCard
                  key={group.productCode}
                  group={group}
                  enriched={enrichedMap[group.productCode]}
                  isLoading={loadingCodes.has(group.productCode)}
                  showSheetTags={activeTab === ALL_SHEETS_TAB}
                  onRefresh={(code) => queueRef.current?.enqueueSingle(code, 0)}
                />
              ))}
            </main>
          )}

          <Pagination
            page={safePage}
            totalPages={totalPages}
            pageSize={settings.pageSize}
            totalItems={filteredGroups.length}
            onPageChange={(p) => {
              setPage(p);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onPageSizeChange={(size) => handleSaveSettings({ ...settings, pageSize: size })}
          />
        </>
      )}

      <SettingsModal
        isOpen={settingsOpen}
        settings={settings}
        storageStats={storageStats}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onClearEnriched={async () => {
          await clearEnrichedProducts();
          setEnrichedMap({});
          await refreshStats();
        }}
        onClearAll={async () => {
          queueRef.current?.clearAll();
          await clearAllData();
          setWorkbook(null);
          setEnrichedMap({});
          await refreshStats();
          setSettingsOpen(false);
        }}
      />

      <WatchlistModal
        isOpen={watchlistOpen}
        watches={watches}
        schedule={watchSchedule}
        nextAlarmAt={nextAlarmAt}
        isCheckingNow={isCheckingWatches}
        lastCheckMessage={watchCheckMsg}
        onClose={() => {
          setWatchCheckMsg(null);
          setWatchlistOpen(false);
        }}
        onSaveWatches={(next) => void handleSaveWatches(next)}
        onSaveSchedule={(next) => void handleSaveWatchSchedule(next)}
        onRunCheckNow={() => void handleRunWatchCheckNow()}
        onApplyWatchFilter={applyWatchToFilters}
      />

      <footer className="app-footer">
        <span>Недопилено — каталог залишків ВіЯр</span>
        <span>•</span>
        <a
          href="https://github.com/dmytro-sychov/nedopyleno"
          target="_blank"
          rel="noopener noreferrer"
          className="about-link"
        >
          GitHub
        </a>
      </footer>
    </div>
  );
}
