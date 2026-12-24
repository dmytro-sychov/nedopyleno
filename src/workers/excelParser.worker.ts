import { parseRemnantsWorkbook } from '../lib/excelParser';

export interface ParseWorkerRequest {
  buffer: ArrayBuffer;
}

export type ParseWorkerResponse =
  | { ok: true; sheetNames: string[]; rows: ReturnType<typeof parseRemnantsWorkbook>['rows'] }
  | { ok: false; error: string };

self.addEventListener('message', (event: MessageEvent<ParseWorkerRequest>) => {
  try {
    const result = parseRemnantsWorkbook(event.data.buffer);
    const response: ParseWorkerResponse = {
      ok: true,
      sheetNames: result.sheetNames,
      rows: result.rows,
    };
    self.postMessage(response);
  } catch (err) {
    const response: ParseWorkerResponse = {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
});
