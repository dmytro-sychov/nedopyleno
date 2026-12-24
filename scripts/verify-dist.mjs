import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const distDir = resolve(process.cwd(), 'dist');

function assert(cond, msg) {
  if (!cond) {
    console.error(`VERIFY FAILED: ${msg}`);
    process.exit(1);
  }
}

assert(existsSync(distDir), 'dist/ directory does not exist');
assert(existsSync(join(distDir, 'manifest.json')), 'dist/manifest.json missing');
assert(existsSync(join(distDir, 'viewer.html')), 'dist/viewer.html missing');
assert(existsSync(join(distDir, 'service-worker.js')), 'dist/service-worker.js missing');

const manifest = JSON.parse(readFileSync(join(distDir, 'manifest.json'), 'utf8'));
assert(manifest.manifest_version === 3, 'manifest_version must be 3');
assert(!manifest.action?.default_popup, 'action.default_popup must not be set');
assert(
  manifest.background?.service_worker === 'service-worker.js',
  'background.service_worker must be service-worker.js',
);

for (const [size, relPath] of Object.entries(manifest.icons ?? {})) {
  const fullPath = join(distDir, relPath);
  assert(existsSync(fullPath), `Icon ${size} missing at ${relPath}`);
  const buf = readFileSync(fullPath);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const expected = Number(size);
  assert(w === expected && h === expected, `Icon ${relPath} dimensions ${w}x${h} != ${expected}x${expected}`);
}

const viewerHtml = readFileSync(join(distDir, 'viewer.html'), 'utf8');
assert(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(viewerHtml), 'viewer.html must not contain inline <script>');
assert(!/\son[a-z]+\s*=/i.test(viewerHtml), 'viewer.html must not contain inline event handlers');

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) {
      out.push(...walkFiles(p));
    } else if (p.endsWith('.js') || p.endsWith('.html')) {
      out.push(p);
    }
  }
  return out;
}

for (const file of walkFiles(distDir)) {
  const text = readFileSync(file, 'utf8');
  assert(!/\beval\s*\(/.test(text), `Disallowed eval() found in ${file}`);
}

console.log('dist/ verification passed: MV3 manifest, PNG icons, CSP, and bundle checks OK.');
