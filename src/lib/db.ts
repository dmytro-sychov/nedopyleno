import type { EnrichedProduct, WorkbookRecord } from '../types/models';

const DB_NAME = 'nedopyleno_db';
const DB_VERSION = 4;
const STORE_WORKBOOKS = 'workbooks';
const STORE_PRODUCTS = 'products';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_WORKBOOKS)) {
        db.createObjectStore(STORE_WORKBOOKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PRODUCTS)) {
        db.createObjectStore(STORE_PRODUCTS, { keyPath: 'productCode' });
      } else if (event.oldVersion > 0 && event.oldVersion < 4) {
        // Clear cached product records so options (e.g. Чистий розмір) are fetched
        req.transaction?.objectStore(STORE_PRODUCTS).clear();
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
        tx.oncomplete = () => db.close();
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('IndexedDB transaction failed'));
        };
      }),
  );
}

export async function saveWorkbook(record: WorkbookRecord): Promise<void> {
  await runTx(STORE_WORKBOOKS, 'readwrite', (store) => store.put(record));
}

export async function getLatestWorkbook(): Promise<WorkbookRecord | null> {
  const result = await runTx<WorkbookRecord | undefined>(STORE_WORKBOOKS, 'readonly', (store) =>
    store.get('latest'),
  );
  return result ?? null;
}

export async function clearWorkbook(): Promise<void> {
  await runTx(STORE_WORKBOOKS, 'readwrite', (store) => store.clear());
}

export async function getEnrichedProduct(productCode: string): Promise<EnrichedProduct | null> {
  const result = await runTx<EnrichedProduct | undefined>(STORE_PRODUCTS, 'readonly', (store) =>
    store.get(productCode),
  );
  return result ?? null;
}

export async function getAllEnrichedProducts(): Promise<Record<string, EnrichedProduct>> {
  const list = await runTx<EnrichedProduct[]>(STORE_PRODUCTS, 'readonly', (store) => store.getAll());
  const map: Record<string, EnrichedProduct> = {};
  for (const item of list) {
    map[item.productCode] = item;
  }
  return map;
}

export async function saveEnrichedProduct(product: EnrichedProduct): Promise<void> {
  await runTx(STORE_PRODUCTS, 'readwrite', (store) => store.put(product));
}

export async function clearEnrichedProducts(): Promise<void> {
  await runTx(STORE_PRODUCTS, 'readwrite', (store) => store.clear());
}

export async function clearAllData(): Promise<void> {
  await Promise.all([clearWorkbook(), clearEnrichedProducts()]);
}

export async function getStorageStats(): Promise<{
  hasWorkbook: boolean;
  rowCount: number;
  enrichedCount: number;
  workbookFetchedAt: number | null;
}> {
  const [wb, enrichedCount] = await Promise.all([
    getLatestWorkbook(),
    runTx<number>(STORE_PRODUCTS, 'readonly', (store) => store.count()),
  ]);
  return {
    hasWorkbook: Boolean(wb),
    rowCount: wb?.rows.length ?? 0,
    enrichedCount,
    workbookFetchedAt: wb?.fetchedAt ?? null,
  };
}
