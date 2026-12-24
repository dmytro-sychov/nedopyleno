import type { EnrichedProduct } from '../types/models';
import { ViyarHttpError, lookupProductByCode } from './viyarApi';
import { saveEnrichedProduct } from './db';

export interface BulkEnrichmentState {
  status: 'idle' | 'running' | 'paused';
  total: number;
  completed: number;
  failed: number;
}

interface QueueItem {
  code: string;
  priority: 0 | 1 | 2;
  isBulk: boolean;
}

export interface EnrichmentQueueOptions {
  concurrency?: number;
  delayMs?: number;
  baseBackoffMs?: number;
  maxRetries?: number;
  cityId?: string;
  cityKey?: string;
  lookupFn?: (code: string, opts: { cityId?: string; cityKey?: string }) => Promise<EnrichedProduct>;
  saveFn?: (product: EnrichedProduct) => Promise<void>;
  onProduct?: (product: EnrichedProduct) => void;
  onLoadingChange?: (loadingCodes: Set<string>) => void;
  onBulkChange?: (state: BulkEnrichmentState) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class EnrichmentQueue {
  private concurrency: number;
  private delayMs: number;
  private baseBackoffMs: number;
  private maxRetries: number;
  private cityId?: string;
  private cityKey?: string;
  private lookupFn: NonNullable<EnrichmentQueueOptions['lookupFn']>;
  private saveFn: NonNullable<EnrichmentQueueOptions['saveFn']>;
  private onProduct?: (product: EnrichedProduct) => void;
  private onLoadingChange?: (loadingCodes: Set<string>) => void;
  private onBulkChange?: (state: BulkEnrichmentState) => void;

  private queue: QueueItem[] = [];
  private activeCount = 0;
  private loadingCodes = new Set<string>();
  private bulkCodes = new Set<string>();
  private bulkState: BulkEnrichmentState = {
    status: 'idle',
    total: 0,
    completed: 0,
    failed: 0,
  };

  constructor(options: EnrichmentQueueOptions = {}) {
    this.concurrency = Math.max(1, Math.min(4, options.concurrency ?? 2));
    this.delayMs = options.delayMs ?? 250;
    this.baseBackoffMs = options.baseBackoffMs ?? 1000;
    this.maxRetries = options.maxRetries ?? 3;
    this.cityId = options.cityId;
    this.cityKey = options.cityKey;
    this.lookupFn = options.lookupFn ?? lookupProductByCode;
    this.saveFn = options.saveFn ?? saveEnrichedProduct;
    this.onProduct = options.onProduct;
    this.onLoadingChange = options.onLoadingChange;
    this.onBulkChange = options.onBulkChange;
  }

  public setContext(ctx: { cityId?: string; cityKey?: string; concurrency?: number }): void {
    if (ctx.cityId !== undefined) this.cityId = ctx.cityId;
    if (ctx.cityKey !== undefined) this.cityKey = ctx.cityKey;
    if (ctx.concurrency !== undefined) {
      this.concurrency = Math.max(1, Math.min(4, ctx.concurrency));
    }
  }

  public getBulkState(): BulkEnrichmentState {
    return { ...this.bulkState };
  }

  public enqueueSingle(code: string, priority: 0 | 1 = 0): void {
    this.addItem({ code, priority, isBulk: false });
    this.pump();
  }

  public enqueueVisible(codes: string[]): void {
    for (const code of codes) {
      this.addItem({ code, priority: 1, isBulk: false });
    }
    this.pump();
  }

  public startBulk(codes: string[]): void {
    const unique = Array.from(new Set(codes));
    if (unique.length === 0) return;

    this.bulkCodes = new Set(unique);
    this.bulkState = {
      status: 'running',
      total: unique.length,
      completed: 0,
      failed: 0,
    };
    for (const code of unique) {
      this.addItem({ code, priority: 2, isBulk: true });
    }
    this.emitBulk();
    this.pump();
  }

  public pauseBulk(): void {
    if (this.bulkState.status !== 'running') return;
    this.bulkState = { ...this.bulkState, status: 'paused' };
    this.emitBulk();
  }

  public resumeBulk(): void {
    if (this.bulkState.status !== 'paused') return;
    this.bulkState = { ...this.bulkState, status: 'running' };
    this.emitBulk();
    this.pump();
  }

  public cancelBulk(): void {
    this.queue = this.queue.filter((item) => !item.isBulk);
    this.bulkCodes.clear();
    this.bulkState = {
      status: 'idle',
      total: 0,
      completed: 0,
      failed: 0,
    };
    this.emitBulk();
  }

  public clearAll(): void {
    this.queue = [];
    this.bulkCodes.clear();
    this.bulkState = {
      status: 'idle',
      total: 0,
      completed: 0,
      failed: 0,
    };
    this.emitBulk();
  }

  private addItem(item: QueueItem): void {
    if (this.loadingCodes.has(item.code)) return;
    const existingIdx = this.queue.findIndex((q) => q.code === item.code);
    if (existingIdx !== -1) {
      if (item.priority < this.queue[existingIdx].priority) {
        this.queue[existingIdx].priority = item.priority;
      }
      if (item.isBulk) {
        this.queue[existingIdx].isBulk = true;
      }
      return;
    }
    this.queue.push(item);
    this.queue.sort((a, b) => a.priority - b.priority);
  }

  private emitLoading(): void {
    this.onLoadingChange?.(new Set(this.loadingCodes));
  }

  private emitBulk(): void {
    this.onBulkChange?.({ ...this.bulkState });
  }

  private nextRunnableIndex(): number {
    for (let i = 0; i < this.queue.length; i += 1) {
      const item = this.queue[i];
      if (item.isBulk && this.bulkState.status === 'paused' && item.priority === 2) {
        continue;
      }
      return i;
    }
    return -1;
  }

  private pump(): void {
    while (this.activeCount < this.concurrency) {
      const idx = this.nextRunnableIndex();
      if (idx === -1) break;
      const [item] = this.queue.splice(idx, 1);
      this.activeCount += 1;
      this.loadingCodes.add(item.code);
      this.emitLoading();
      void this.runItem(item);
    }
  }

  private async runItem(item: QueueItem): Promise<void> {
    let result: EnrichedProduct | null = null;
    let failed = false;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        result = await this.lookupFn(item.code, {
          cityId: this.cityId,
          cityKey: this.cityKey,
        });
        break;
      } catch (err) {
        const isRetryable =
          err instanceof ViyarHttpError && (err.status === 429 || err.status >= 500);
        if (isRetryable && attempt < this.maxRetries) {
          await sleep(this.baseBackoffMs * 2 ** attempt);
          continue;
        }
        failed = true;
        const message = err instanceof Error ? err.message : String(err);
        result = {
          productCode: item.code,
          title: `Товар ${item.code}`,
          productUrl: null,
          searchUrl: `https://viyar.ua/ua/search?page=1&q=${encodeURIComponent(item.code)}`,
          images: [],
          price: null,
          oldPrice: null,
          currency: 'UAH',
          measure: null,
          availability: null,
          brand: null,
          matchStatus: 'error',
          errorMessage: message,
          fetchedAt: Date.now(),
          cityId: this.cityId ?? '',
        };
        break;
      }
    }

    if (result) {
      try {
        await this.saveFn(result);
      } catch {
        // Ignore IDB write error so UI still updates
      }
      this.onProduct?.(result);
    }

    if (this.bulkCodes.has(item.code)) {
      this.bulkCodes.delete(item.code);
      this.bulkState = {
        ...this.bulkState,
        completed: this.bulkState.completed + 1,
        failed: this.bulkState.failed + (failed ? 1 : 0),
      };
      if (this.bulkState.completed >= this.bulkState.total) {
        this.bulkState = { ...this.bulkState, status: 'idle' };
      }
      this.emitBulk();
    }

    this.loadingCodes.delete(item.code);
    this.emitLoading();

    if (this.delayMs > 0) {
      await sleep(this.delayMs);
    }
    this.activeCount -= 1;
    this.pump();
  }
}
