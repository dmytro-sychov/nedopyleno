import { describe, expect, it } from 'vitest';
import {
  bytesToBase64,
  bytesToHex,
  decryptViyarEnvelope,
  deriveViyarKeys,
  signViyarRequest,
} from '../viyarCrypto';

describe('viyarCrypto', () => {
  it('derives HKDF keys, signs requests, and decrypts AES-GCM envelopes with AAD', async () => {
    const secretHex = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const { sigKey, encKey } = await deriveViyarKeys(secretHex);

    const sigHeaders = await signViyarRequest(
      sigKey,
      'GET',
      '/apiNew/catalog/search?page=1',
      null,
      1700000000000,
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    );

    expect(sigHeaders['x-sig-ts']).toBe('1700000000000');
    expect(sigHeaders['x-sig-nonce']).toBe('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(sigHeaders['x-sig']).toMatch(/^[0-9a-f]{64}$/);

    const iv = new Uint8Array(12);
    iv.fill(7);
    const pathname = '/apiNew/remnants/report/67d2fa32a2f1420664e13d8a';
    const payload = { url: 'https://orders-pdf-bucket.s3.eu-central-1.amazonaws.com/test.xlsx' };
    const encoded = new TextEncoder().encode(JSON.stringify(payload));
    const encrypted = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: iv.buffer as ArrayBuffer,
        additionalData: new TextEncoder().encode(pathname),
      },
      encKey,
      encoded,
    );

    const decrypted = await decryptViyarEnvelope<typeof payload>(encKey, pathname, {
      v: 1,
      iv: bytesToHex(iv),
      data: bytesToBase64(new Uint8Array(encrypted)),
    });

    expect(decrypted).toEqual(payload);
  });
});
