const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export interface ViyarEncryptedEnvelope {
  v: number;
  iv: string;
  data: string;
}

export interface ViyarDerivedKeys {
  sigKey: CryptoKey;
  encKey: CryptoKey;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  if (clean.length % 2 !== 0) {
    throw new Error('Invalid hex string length');
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) {
      throw new Error('Invalid hex character');
    }
    bytes[i] = byte;
  }
  return bytes;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', utf8Encoder.encode(input));
  return bytesToHex(new Uint8Array(digest));
}

export async function deriveViyarKeys(secretHex: string): Promise<ViyarDerivedKeys> {
  const rawSecret = hexToBytes(secretHex);
  const baseKey = await crypto.subtle.importKey('raw', rawSecret.buffer as ArrayBuffer, 'HKDF', false, [
    'deriveKey',
  ]);

  const emptySalt = new Uint8Array(0);
  const sigKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: emptySalt,
      info: utf8Encoder.encode('viyar:hmac:sig:v1'),
    },
    baseKey,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign'],
  );

  const encKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: emptySalt,
      info: utf8Encoder.encode('viyar:hmac:enc:v1'),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt', 'encrypt'],
  );

  return { sigKey, encKey };
}

export async function signViyarRequest(
  sigKey: CryptoKey,
  method: string,
  pathWithSearch: string,
  body: string | null | undefined,
  tsMs: number,
  nonceHex?: string,
): Promise<{ 'x-sig-ts': string; 'x-sig-nonce': string; 'x-sig': string }> {
  const nonce =
    nonceHex ??
    bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const bodyHash = await sha256Hex(body ?? '');
  const payload = [method.toUpperCase(), pathWithSearch, bodyHash, String(tsMs), nonce].join('\n');
  const sigBuffer = await crypto.subtle.sign('HMAC', sigKey, utf8Encoder.encode(payload));
  return {
    'x-sig-ts': String(tsMs),
    'x-sig-nonce': nonce,
    'x-sig': bytesToHex(new Uint8Array(sigBuffer)),
  };
}

export async function decryptViyarEnvelope<T = unknown>(
  encKey: CryptoKey,
  pathname: string,
  envelope: ViyarEncryptedEnvelope,
): Promise<T> {
  const iv = hexToBytes(envelope.iv);
  const cipherBytes = base64ToBytes(envelope.data);
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv.buffer as ArrayBuffer,
      additionalData: utf8Encoder.encode(pathname),
    },
    encKey,
    cipherBytes.buffer as ArrayBuffer,
  );
  return JSON.parse(utf8Decoder.decode(plaintext)) as T;
}

export function isEncryptedEnvelope(value: unknown): value is ViyarEncryptedEnvelope {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.v === 'number' && typeof v.iv === 'string' && typeof v.data === 'string';
}
