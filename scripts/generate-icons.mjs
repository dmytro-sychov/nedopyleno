import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const ICONS_DIR = resolve(process.cwd(), 'public/icons');
const SIZES = [16, 32, 48, 128];

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const crcInput = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function blendPixel(buf, idx, r, g, b, a) {
  const alpha = clamp01(a);
  if (alpha <= 0) return;
  const dstA = buf[idx + 3] / 255;
  const outA = alpha + dstA * (1 - alpha);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * alpha + buf[idx] * dstA * (1 - alpha)) / outA);
  buf[idx + 1] = Math.round((g * alpha + buf[idx + 1] * dstA * (1 - alpha)) / outA);
  buf[idx + 2] = Math.round((b * alpha + buf[idx + 2] * dstA * (1 - alpha)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function roundedRectCoverage(px, py, x0, y0, x1, y1, radius) {
  const cx = Math.max(x0 + radius, Math.min(px, x1 - radius));
  const cy = Math.max(y0 + radius, Math.min(py, y1 - radius));
  const dx = px - cx;
  const dy = py - cy;
  const dist = Math.hypot(dx, dy) - radius;
  const inBox = px >= x0 && px <= x1 && py >= y0 && py <= y1;
  if (!inBox && dist > 0.75) return 0;
  return clamp01(0.5 - dist);
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = size * 0.06;
  const rad = size * 0.22;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      // Background rounded square with subtle emerald-slate gradient
      const bgCov = roundedRectCoverage(px, py, pad, pad, size - pad, size - pad, rad);
      if (bgCov > 0) {
        const t = (px + py) / (2 * size);
        const r = Math.round(13 + t * 8);
        const g = Math.round(92 + t * 38);
        const b = Math.round(88 + t * 30);
        blendPixel(rgba, idx, r, g, b, bgCov);
      }

      // Back sheet panel (amber/oak)
      const backCov = roundedRectCoverage(
        px,
        py,
        size * 0.22,
        size * 0.22,
        size * 0.68,
        size * 0.66,
        size * 0.07,
      );
      if (backCov > 0) {
        blendPixel(rgba, idx, 245, 158, 11, backCov);
      }

      // Middle sheet panel (warm cream)
      const midCov = roundedRectCoverage(
        px,
        py,
        size * 0.28,
        size * 0.30,
        size * 0.75,
        size * 0.74,
        size * 0.07,
      );
      if (midCov > 0) {
        blendPixel(rgba, idx, 254, 243, 199, midCov);
      }

      // Front sheet panel (crisp white) with cut-off corner accent
      const frontCov = roundedRectCoverage(
        px,
        py,
        size * 0.34,
        size * 0.38,
        size * 0.80,
        size * 0.82,
        size * 0.07,
      );
      if (frontCov > 0) {
        blendPixel(rgba, idx, 255, 255, 255, frontCov);
      }

      // Accent emerald stripe inside front panel (represents remnant dimensions bar)
      const bar1Cov = roundedRectCoverage(
        px,
        py,
        size * 0.42,
        size * 0.50,
        size * 0.72,
        size * 0.57,
        size * 0.03,
      );
      if (bar1Cov > 0) {
        blendPixel(rgba, idx, 13, 148, 136, bar1Cov);
      }

      const bar2Cov = roundedRectCoverage(
        px,
        py,
        size * 0.42,
        size * 0.63,
        size * 0.63,
        size * 0.70,
        size * 0.03,
      );
      if (bar2Cov > 0) {
        blendPixel(rgba, idx, 217, 119, 6, bar2Cov);
      }
    }
  }

  return encodePng(size, size, rgba);
}

mkdirSync(ICONS_DIR, { recursive: true });
for (const size of SIZES) {
  const outPath = resolve(ICONS_DIR, `icon-${size}.png`);
  writeFileSync(outPath, renderIcon(size));
  console.log(`Generated ${outPath} (${size}x${size})`);
}
