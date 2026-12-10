#!/usr/bin/env node
// Scans files (and optionally commit messages) for denylisted terms without ever
// storing a term in clear text: the denylist holds only a salted sha256 per term and
// its length. Usage:
//   node scripts/check-forbidden-terms.mjs                  scan every tracked file
//   node scripts/check-forbidden-terms.mjs --git-log <range> scan commit messages
//   WAYFIND_FORBIDDEN_TERMS=a,b node scripts/check-forbidden-terms.mjs add
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// WAYFIND_DENYLIST_FILE lets tests point the script at a temporary denylist.
export const DENYLIST_PATH = process.env.WAYFIND_DENYLIST_FILE ?? join(here, 'forbidden-terms.json');

export function hashTerm(salt, term) {
  return createHash('sha256').update(salt + term).digest('hex');
}

/** Builds a denylist object from clear-text terms (used by `add` and by tests). */
export function makeDenylist(salt, terms) {
  return { salt, terms: terms.map((t) => t.toLowerCase()).filter(Boolean).map((t) => ({ length: t.length, sha256: hashTerm(salt, t) })) };
}

/** Returns the 1-based line numbers of `text` that contain a denylisted term. */
export function scanText(text, denylist) {
  const byLength = new Map();
  for (const { length, sha256 } of denylist.terms) {
    if (!byLength.has(length)) byLength.set(length, new Set());
    byLength.get(length).add(sha256);
  }
  const hits = [];
  const lines = text.toLowerCase().split('\n');
  lines.forEach((line, index) => {
    for (const [length, hashes] of byLength) {
      let found = false;
      for (let i = 0; i + length <= line.length && !found; i++) {
        found = hashes.has(hashTerm(denylist.salt, line.slice(i, i + length)));
      }
      if (found) {
        hits.push(index + 1);
        return;
      }
    }
  });
  return hits;
}

// Resolve git once to an absolute path so no PATH lookup happens when spawning.
const GIT = process.env.GIT_BIN ?? ['/usr/bin/git', '/usr/local/bin/git', '/opt/homebrew/bin/git'].find((p) => existsSync(p));
if (!GIT) throw new Error('git not found; set GIT_BIN to its absolute path.');

function loadDenylist() {
  return JSON.parse(readFileSync(DENYLIST_PATH, 'utf8'));
}

function add() {
  const raw = process.env.WAYFIND_FORBIDDEN_TERMS ?? '';
  const terms = raw.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (terms.length === 0) {
    console.error('Set WAYFIND_FORBIDDEN_TERMS to a comma-separated list.');
    return 1;
  }
  const denylist = loadDenylist();
  const known = new Set(denylist.terms.map((t) => t.sha256));
  let added = 0;
  for (const entry of makeDenylist(denylist.salt, terms).terms) {
    if (known.has(entry.sha256)) continue;
    denylist.terms.push(entry);
    known.add(entry.sha256);
    added++;
  }
  writeFileSync(DENYLIST_PATH, JSON.stringify(denylist, null, 2) + '\n');
  console.log(`Added ${added} term(s); the denylist now holds ${denylist.terms.length}.`);
  return 0;
}

function isBinary(buffer) {
  return buffer.subarray(0, 8000).includes(0);
}

function scanFiles(denylist) {
  const files = execFileSync(GIT, ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean);
  let failures = 0;
  for (const file of files) {
    let buffer;
    try {
      buffer = readFileSync(file);
    } catch {
      continue; // deleted in the working tree
    }
    if (isBinary(buffer)) continue;
    for (const line of scanText(buffer.toString('utf8'), denylist)) {
      console.error(`${file}:${line}: forbidden term`);
      failures++;
    }
  }
  return failures;
}

function scanGitLog(denylist, range) {
  const out = execFileSync(GIT, ['log', '--format=%H%x00%B%x01', range], { encoding: 'utf8', maxBuffer: 1 << 28 });
  let failures = 0;
  for (const entry of out.split('\x01')) {
    const [sha, body = ''] = entry.replace(/^\n/, '').split('\0');
    if (!sha) continue;
    for (const line of scanText(body, denylist)) {
      console.error(`commit ${sha}:${line}: forbidden term in commit message`);
      failures++;
    }
  }
  return failures;
}

function main(argv) {
  if (argv[0] === 'add') return add();
  const denylist = loadDenylist();
  if (denylist.terms.length === 0) {
    if (process.env.CI === 'true') {
      console.error('The forbidden-terms denylist is empty; refusing to pass under CI.');
      return 1;
    }
    console.warn('Warning: the forbidden-terms denylist is empty, so nothing was checked.');
    return 0;
  }
  const rangeAt = argv.indexOf('--git-log');
  if (rangeAt !== -1) {
    const range = argv[rangeAt + 1];
    if (!range) {
      console.error('--git-log needs a revision range.');
      return 1;
    }
    return scanGitLog(denylist, range) > 0 ? 1 : 0;
  }
  return scanFiles(denylist) > 0 ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
