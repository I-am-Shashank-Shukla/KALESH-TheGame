#!/usr/bin/env node
import { deflateRawSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const EXPORT_DIR = path.join(ROOT_DIR, 'exports');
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

function collectFiles(absDir, relBase, outList) {
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const absPath = path.join(absDir, entry.name);
    const relPath = `${relBase}/${entry.name}`;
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
  const files = [];
  for (const rel of INCLUDE_FILES) {
    const abs = path.join(ROOT_DIR, rel);
    if (!fs.existsSync(abs)) {
      throw new Error(`Missing required root file: ${rel}`);
    }
    files.push({ absPath: abs, zipName: rel });
  }
  for (const dir of INCLUDE_DIRS) {
    collectFiles(path.join(ROOT_DIR, dir), dir, files);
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

  fs.mkdirSync(EXPORT_DIR, { recursive: true });
  const zipBuf = buildZipBuffer(files);
  fs.writeFileSync(OUT_ZIP_PATH, zipBuf);

  const zipMb = zipBuf.length / (1024 * 1024);
  if (zipMb >= 5.0) {
    throw new Error(`Portal ZIP exceeds 5.0 MB budget: ${zipMb.toFixed(2)} MB`);
  }

  const rootHasIndex = files.some((f) => f.zipName === 'index.html');
  console.log('=== KALESH Portal ZIP Packager ===');
  console.log(`Output:       ${path.relative(ROOT_DIR, OUT_ZIP_PATH).replace(/\\/g, '/')}`);
  console.log(`Root index:   ${rootHasIndex ? 'YES (index.html at ZIP root)' : 'NO'}`);
  console.log(`File count:   ${files.length}`);
  console.log(`Raw size:     ${(totalRawBytes / 1024).toFixed(1)} KB (${(totalRawBytes / (1024 * 1024)).toFixed(2)} MB)`);
  console.log(`ZIP size:     ${(zipBuf.length / 1024).toFixed(1)} KB (${zipMb.toFixed(3)} MB) [< 5.0 MB OK]`);
  console.log('Leading "/":  0 violations');
}

main();
