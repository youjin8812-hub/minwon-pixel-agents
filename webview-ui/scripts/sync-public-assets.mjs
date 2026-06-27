import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const webviewRoot = path.resolve(here, '..');
const repoRoot = path.resolve(webviewRoot, '..');
const destAssets = path.join(webviewRoot, 'public', 'assets');

const sourceCandidates = [
  path.join(repoRoot, 'public', 'assets'),
  path.join(repoRoot, 'assets'),
  path.join(webviewRoot, 'public', 'assets'),
];

const requiredEntries = [
  'characters',
  'floors',
  'furniture',
  'pets',
  'walls',
  'default-layout-1.json',
];

function samePath(a, b) {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

function hasRequiredEntries(dir) {
  return requiredEntries.every((entry) => fs.existsSync(path.join(dir, entry)));
}

function copyAssets(source, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(source, dest, {
    recursive: true,
    force: true,
    errorOnExist: false,
  });
}

const sourceAssets = sourceCandidates.find((candidate) => fs.existsSync(candidate));

if (!sourceAssets) {
  throw new Error(
    [
      'Pixel asset directory was not found.',
      `Checked: ${sourceCandidates.join(', ')}`,
      'Expected an assets directory containing characters, floors, walls, furniture, pets, and default-layout-1.json.',
    ].join(' '),
  );
}

if (!samePath(sourceAssets, destAssets)) {
  copyAssets(sourceAssets, destAssets);
}

if (!hasRequiredEntries(destAssets)) {
  const missing = requiredEntries.filter((entry) => !fs.existsSync(path.join(destAssets, entry)));
  throw new Error(`Pixel assets are incomplete in ${destAssets}. Missing: ${missing.join(', ')}`);
}

console.log(`[sync-public-assets] Pixel assets ready: ${destAssets}`);
