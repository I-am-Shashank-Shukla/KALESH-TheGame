#!/usr/bin/env node
import { deflateRawSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const EXPORT_DIR = path.join(ROOT_DIR, 'exports');
const STAGING_DIR = path.join(EXPORT_DIR, '_portal_staging');
const OUT_ZIP_PATH = path.join(EXPORT_DIR, 'kalesh-crazygames.zip');

const INCLUDE_FILES = ['index.html'];
const INCLUDE_DIRS = ['css', 'js', 'assets'];
const ALLOWED_EXTS = new Set([
  '.html',
  '.css',
  '.js',
  '.mjs',
  '.json',
  '.webp',
  '.png',
  '.jpg',
  '.jpeg',
  '.svg',
  '.mp3',
  '.wav',
  '.ogg',
  '.woff',
  '.woff2',
]);
const BLOCKED_EXTENSIONS = new Set(['.md', '.txt', '.zip', '.webm', '.mp4', '.tmp', '.bak', '.log']);

// Precompute standard IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(mtimeMs) {
  const d = new Date(mtimeMs);
  const year = Math.max(1980, d.getFullYear());
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = d.getHours();
  const mins = d.getMinutes();
  const secs = Math.floor(d.getSeconds() / 2);
  const dosTime = (hours << 11) | (mins << 5) | secs;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

function copyFilteredDir(srcDir, dstDir) {
  if (!fs.existsSync(srcDir)) return;
  const entries = fs.readdirSync(srcDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyFilteredDir(srcPath, dstPath);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (BLOCKED_EXTENSIONS.has(ext) || !ALLOWED_EXTS.has(ext)) {
      continue;
    }
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
    fs.copyFileSync(srcPath, dstPath);
  }
}

function collectFiles(absDir, relBase, outList) {
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const absPath = path.join(absDir, entry.name);
    const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      collectFiles(absPath, relPath, outList);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (BLOCKED_EXTENSIONS.has(ext) || !ALLOWED_EXTS.has(ext)) {
      continue;
    }
    outList.push({ absPath, zipName: relPath });
  }
}

function checkRelativePaths(files) {
  const leadingSlashHits = [];
  const leadingPattern = /(['"`])\/(assets|js|css|index\.html)\b/g;
  for (const f of files) {
    const ext = path.extname(f.zipName).toLowerCase();
    if (ext !== '.html' && ext !== '.css' && ext !== '.js') continue;
    const content = fs.readFileSync(f.absPath, 'utf8');
    let match;
    while ((match = leadingPattern.exec(content)) !== null) {
      leadingSlashHits.push(`${f.zipName}: "${match[0]}"`);
    }
  }
  return leadingSlashHits;
}

function buildZipBuffer(files) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const file of files) {
    const rawData = fs.readFileSync(file.absPath);
    const stat = fs.statSync(file.absPath);
    const { dosTime, dosDate } = toDosTimeDate(stat.mtimeMs);
    const nameBuf = Buffer.from(file.zipName, 'utf8');
    const crc = crc32(rawData);

    const compressed = deflateRawSync(rawData, { level: 9 });
    const useStore = compressed.length >= rawData.length;
    const method = useStore ? 0 : 8;
    const payload = useStore ? rawData : compressed;

    // Local File Header (30 bytes + name)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(rawData.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localChunks.push(lfh, nameBuf, payload);

    // Central Directory File Header (46 bytes + name)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(rawData.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralChunks.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, eocd]);
}

function main() {
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
  if (fs.existsSync(STAGING_DIR)) {
    fs.rmSync(STAGING_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(STAGING_DIR, { recursive: true });

  try {
    // 1. Stage production files cleanly into exports/_portal_staging
    for (const rel of INCLUDE_FILES) {
      const src = path.join(ROOT_DIR, rel);
      if (!fs.existsSync(src)) {
        throw new Error(`Missing required root file: ${rel}`);
      }
      fs.copyFileSync(src, path.join(STAGING_DIR, rel));
    }
    for (const dir of INCLUDE_DIRS) {
      copyFilteredDir(path.join(ROOT_DIR, dir), path.join(STAGING_DIR, dir));
    }

    // 2. Strip assets/sounds/meme/ completely from the staged Portal build
    const stagedMemeDir = path.join(STAGING_DIR, 'assets', 'sounds', 'meme');
    if (fs.existsSync(stagedMemeDir)) {
      fs.rmSync(stagedMemeDir, { recursive: true, force: true });
    }
    if (fs.existsSync(stagedMemeDir)) {
      throw new Error('Failed to strip assets/sounds/meme/ from Portal staging folder');
    }

    // 3. Auto-discover any royalty-free Portal override MP3s in assets/sounds/portal/
    const stagedPortalSoundsDir = path.join(STAGING_DIR, 'assets', 'sounds', 'portal');
    const portalOverrideKeys = [];
    if (fs.existsSync(stagedPortalSoundsDir)) {
      for (const entry of fs.readdirSync(stagedPortalSoundsDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        if (entry.name.toLowerCase().endsWith('.mp3')) {
          portalOverrideKeys.push(path.basename(entry.name, '.mp3'));
        }
      }
      portalOverrideKeys.sort((a, b) => a.localeCompare(b));
    }

    // 4. Rewrite staged js/config/buildMode.js to BUILD_MODE = 'portal'
    const stagedBuildModePath = path.join(STAGING_DIR, 'js', 'config', 'buildMode.js');
    fs.mkdirSync(path.dirname(stagedBuildModePath), { recursive: true });
    fs.writeFileSync(
      stagedBuildModePath,
      [
        '/**',
        ' * Portal ZIP build target (generated automatically by scripts/build_portal_zip.mjs).',
        ' */',
        "export const BUILD_MODE = 'portal';",
        `export const PORTAL_SOUND_MANIFEST = Object.freeze(${JSON.stringify(portalOverrideKeys)});`,
        '',
      ].join('\n'),
      'utf8'
    );

    // 5. Collect staged files & verify zero meme audio or leading "/" paths
    const files = [];
    for (const rel of INCLUDE_FILES) {
      files.push({ absPath: path.join(STAGING_DIR, rel), zipName: rel });
    }
    for (const dir of INCLUDE_DIRS) {
      collectFiles(path.join(STAGING_DIR, dir), dir, files);
    }

    const memeLeaks = files.filter((f) => f.zipName.startsWith('assets/sounds/meme/'));
    if (memeLeaks.length > 0) {
      throw new Error(`Meme files leaked into Portal ZIP: ${memeLeaks.map((f) => f.zipName).join(', ')}`);
    }

    const leadingHits = checkRelativePaths(files);
    if (leadingHits.length > 0) {
      throw new Error(`Found leading-slash asset paths (portal incompatible):\n  ${leadingHits.join('\n  ')}`);
    }

    let totalRawBytes = 0;
    for (const f of files) {
      if (f.zipName.includes('\\') || f.zipName.startsWith('/')) {
        throw new Error(`Invalid ZIP entry path: ${f.zipName}`);
      }
      totalRawBytes += fs.statSync(f.absPath).size;
    }

    // 6. Write final Portal ZIP
    const zipBuf = buildZipBuffer(files);
    fs.writeFileSync(OUT_ZIP_PATH, zipBuf);

    const zipMb = zipBuf.length / (1024 * 1024);
    if (zipMb >= 5.0) {
      throw new Error(`Portal ZIP exceeds 5.0 MB budget: ${zipMb.toFixed(2)} MB`);
    }

    const rootHasIndex = files.some((f) => f.zipName === 'index.html');
    console.log('=== KALESH Portal ZIP Packager ===');
    console.log(`Build mode:   portal (assets/sounds/meme/ stripped; portal overrides: ${portalOverrideKeys.length})`);
    console.log(`Output:       ${path.relative(ROOT_DIR, OUT_ZIP_PATH).replace(/\\/g, '/')}`);
    console.log(`Root index:   ${rootHasIndex ? 'YES (index.html at ZIP root)' : 'NO'}`);
    console.log(`File count:   ${files.length}`);
    console.log(`Raw size:     ${(totalRawBytes / 1024).toFixed(1)} KB (${(totalRawBytes / (1024 * 1024)).toFixed(2)} MB)`);
    console.log(`ZIP size:     ${(zipBuf.length / 1024).toFixed(1)} KB (${zipMb.toFixed(3)} MB) [< 5.0 MB OK]`);
    console.log('Leading "/":  0 violations');
    console.log('Meme leaks:   0');
  } finally {
    if (fs.existsSync(STAGING_DIR)) {
      fs.rmSync(STAGING_DIR, { recursive: true, force: true });
    }
  }
}

main();
