import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function listFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(full);
    return entry.isFile() ? [full] : [];
  });
}

// This project supports both GitHub Pages' branch-root publication and Vite's
// dist publication. The same /assets/... URL must resolve to the same bytes.
test('every public asset has an identical branch-root published copy', () => {
  const publicAssets = path.join(rootDir, 'public', 'assets');
  const rootAssets = path.join(rootDir, 'assets');
  const files = listFiles(publicAssets);
  assert.ok(files.length > 0, 'public/assets must not be empty');
  const failures: string[] = [];
  for (const source of files) {
    const relative = path.relative(publicAssets, source);
    const target = path.join(rootAssets, relative);
    const printable = relative.split(path.sep).join('/');
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      failures.push(`Missing assets/${printable}`);
      continue;
    }
    if (!fs.readFileSync(source).equals(fs.readFileSync(target))) {
      failures.push(`Different bytes in assets/${printable}`);
    }
  }
  assert.deepEqual(failures, [], 'Root and public assets must match');
});
