#!/usr/bin/env node
/**
 * Push live KALESH URLs to IndexNow after deployment.
 * Usage:
 *   node scripts/ping_indexnow.mjs
 *   node scripts/ping_indexnow.mjs --dry-run
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const HOST = 'kalesh-thegame.pages.dev';
const INDEXNOW_KEY = 'a5a3b08f325799bc8e711632a3a32e1a';
const KEY_FILE = `${INDEXNOW_KEY}.txt`;
const ENDPOINT = 'https://api.indexnow.org/indexnow';

const URL_LIST = [
  `https://${HOST}/`,
  `https://${HOST}/about.html`,
];

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const keyPath = path.join(ROOT_DIR, KEY_FILE);

  if (!fs.existsSync(keyPath)) {
    throw new Error(`Missing IndexNow verification key file at ${keyPath}`);
  }
  const diskKey = fs.readFileSync(keyPath, 'utf8').trim();
  if (diskKey !== INDEXNOW_KEY) {
    throw new Error(`IndexNow key mismatch: expected ${INDEXNOW_KEY}, found ${diskKey}`);
  }

  const payload = {
    host: HOST,
    key: INDEXNOW_KEY,
    keyLocation: `https://${HOST}/${KEY_FILE}`,
    urlList: URL_LIST,
  };

  if (dryRun) {
    console.log('[IndexNow] Dry run OK. Payload:');
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });

    const bodyText = await response.text().catch(() => '');
    if (response.ok) {
      console.log(`[IndexNow] Submitted ${URL_LIST.length} URLs -> HTTP ${response.status}`);
    } else {
      console.warn(
        `[IndexNow] Endpoint returned HTTP ${response.status}${bodyText ? `: ${bodyText}` : ''}`
      );
      process.exitCode = 1;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[IndexNow] Offline or unreachable environment (${msg}); skipping live ping cleanly.`);
  }
}

main();
