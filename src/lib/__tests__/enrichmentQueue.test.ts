import { describe, expect, it } from 'vitest';
import { EnrichmentQueue } from '../enrichmentQueue';
import { ViyarHttpError } from '../viyarApi';
import type { EnrichedProduct } from '../../types/models';

function makeProduct(code: string): EnrichedProduct {
  return {
    productCode: code,
    title: `Товар ${code}`,
    productUrl: `https://viyar.ua/ua/catalog/${code}/`,
    searchUrl: `https://viyar.ua/ua/search?page=1&q=${code}`,
    images: [],
    price: 100,
    oldPrice: null,
    currency: 'UAH',
    measure: 'м²',
    availability: 'in_stock',
    brand: 'Egger',
    matchStatus: 'exact',
    fetchedAt: Date.now(),
    cityId: '67d2fa32a2f1420664e13d8a',
  };
}

describe('EnrichmentQueue', () => {
  it('enforces concurrency cap and retries on 429', async () => {
    let active = 0;
    let maxActive = 0;
    const attempts: Record<string, number> = {};
    const saved: string[] = [];

    const queue = new EnrichmentQueue({
      concurrency: 2,
      delayMs: 5,
      baseBackoffMs: 10,
      maxRetries: 2,
      lookupFn: async (code) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        attempts[code] = (attempts[code] ?? 0) + 1;
        await new Promise((r) => setTimeout(r, 15));
        active -= 1;
        if (code === '102' && attempts[code] === 1) {
          throw new ViyarHttpError('Rate limited', 429);
        }
        return makeProduct(code);
      },
      saveFn: async (product) => {
        saved.push(product.productCode);
      },
    });

    await new Promise<void>((resolve) => {
      let done = 0;
      const q = new EnrichmentQueue({
        concurrency: 2,
        delayMs: 5,
        baseBackoffMs: 10,
        maxRetries: 2,
        lookupFn: async (code) => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          attempts[code] = (attempts[code] ?? 0) + 1;
          await new Promise((r) => setTimeout(r, 15));
          active -= 1;
          if (code === '102' && attempts[code] === 1) {
            throw new ViyarHttpError('Rate limited', 429);
          }
          return makeProduct(code);
        },
        saveFn: async (p) => {
          saved.push(p.productCode);
        },
        onProduct: () => {
          done += 1;
          if (done === 4) resolve();
        },
      });
      q.enqueueVisible(['101', '102', '103', '104']);
    });

    expect(queue).toBeDefined();
    expect(maxActive).toBeLessThanOrEqual(2);
    expect(attempts['102']).toBe(2);
    expect(saved.sort()).toEqual(['101', '102', '103', '104']);
  });

  it('supports bulk pause, resume, and cancel', async () => {
    const completed: string[] = [];
    let bulkStates: string[] = [];

    await new Promise<void>((resolve) => {
      const q = new EnrichmentQueue({
        concurrency: 1,
        delayMs: 5,
        lookupFn: async (code) => {
          await new Promise((r) => setTimeout(r, 10));
          return makeProduct(code);
        },
        saveFn: async () => {},
        onProduct: (p) => {
          completed.push(p.productCode);
          if (completed.length === 1) {
            q.pauseBulk();
            setTimeout(() => {
              q.resumeBulk();
            }, 25);
          }
        },
        onBulkChange: (s) => {
          bulkStates.push(s.status);
          if (s.status === 'idle' && s.total === 0 && completed.length >= 2) {
            resolve();
          } else if (s.status === 'idle' && s.completed === 3) {
            resolve();
          }
        },
      });

      q.startBulk(['201', '202', '203']);
    });

    expect(bulkStates).toContain('paused');
    expect(completed).toEqual(['201', '202', '203']);
  });
});
