import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const distDir = resolve(process.cwd(), 'dist');
const releaseDir = resolve(process.cwd(), 'release');
const zipPath = resolve(releaseDir, 'nedopyleno-cws.zip');

if (!existsSync(distDir)) {
  console.error('dist/ does not exist. Run build first.');
  process.exit(1);
}

mkdirSync(releaseDir, { recursive: true });
if (existsSync(zipPath)) {
  rmSync(zipPath);
}

execFileSync('zip', ['-r', '-q', zipPath, '.'], { cwd: distDir, stdio: 'inherit' });
console.log(`Packaged Chrome Web Store archive: ${zipPath}`);
