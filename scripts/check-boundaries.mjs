#!/usr/bin/env node
// Enforces package boundaries on import statements (see docs/briefs/mvp.md, W1).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const matchesModule = (spec, name) => spec === name || spec.startsWith(`${name}/`);
const isRelative = (spec) => spec.startsWith('./') || spec.startsWith('../') || spec === '.' || spec === '..';

/** Rules per package directory name. Each returns a reason string when the import is forbidden. */
const rules = {
  core: ({ spec, typeOnly }) => {
    if (isRelative(spec)) return undefined;
    if (spec === 'geojson' && typeOnly) return undefined;
    return 'core may import only relative paths and types from geojson';
  },
  maplibre: ({ spec, typeOnly }) =>
    matchesModule(spec, 'maplibre-gl') && !typeOnly ? 'maplibre may import maplibre-gl only as a type' : undefined,
  fixtures: ({ spec }) => forbidRendering(spec, 'fixtures'),
  cli: ({ spec }) => forbidRendering(spec, 'cli'),
  'adapter-indrz': ({ spec }) => forbidRendering(spec, 'adapter-indrz'),
};

function forbidRendering(spec, pkg) {
  return matchesModule(spec, 'maplibre-gl') || matchesModule(spec, 'react') || matchesModule(spec, 'react-dom')
    ? `${pkg} must not import maplibre-gl or react`
    : undefined;
}

function stripComments(text) {
  let out = '';
  let pos = 0;
  for (;;) {
    const start = text.indexOf('/*', pos);
    if (start === -1) break;
    const end = text.indexOf('*/', start + 2);
    const stop = end === -1 ? text.length : end + 2;
    out += text.slice(pos, start) + text.slice(start, stop).replace(/[^\n]/g, ' ');
    pos = stop;
  }
  out += text.slice(pos);
  return out.split('\n').map((l) => (l.trimStart().startsWith('//') ? '' : l)).join('\n');
}

/** Extracts import and re-export specifiers from TypeScript source (linear scan, no backtracking). */
export function extractImports(text) {
  const source = stripComments(text);
  const found = [];
  const keyword = /\b(?:import|export)\b/g;
  for (const m of source.matchAll(keyword)) {
    const from = (m.index ?? 0) + m[0].length;
    const quoteAt = source.slice(from).search(/['"]/);
    if (quoteAt === -1) continue;
    const open = from + quoteAt;
    const close = source.indexOf(source[open], open + 1);
    if (close === -1) continue;
    const spec = source.slice(open + 1, close);
    let clause = source.slice(from, open).trim();
    const line = source.slice(0, m.index).split('\n').length;
    if (m[0] === 'import' && clause === '') {
      found.push({ spec, typeOnly: false, line }); // side-effect import
      continue;
    }
    if (m[0] === 'import' && clause === '(') {
      found.push({ spec, typeOnly: false, line }); // dynamic import
      continue;
    }
    if (!clause.endsWith('from')) continue;
    clause = clause.slice(0, -4).trim();
    let typeOnly = false;
    if (clause.startsWith('type ') || clause.startsWith('type{')) {
      typeOnly = true;
    } else if (clause.startsWith('{') && clause.endsWith('}')) {
      const names = clause.slice(1, -1).split(',').map((n) => n.trim()).filter(Boolean);
      typeOnly = names.length > 0 && names.every((n) => n.startsWith('type '));
    }
    found.push({ spec, typeOnly, line });
  }
  return found;
}

/** Checks one file's text. `pkg` is the package directory name. Returns violation strings. */
export function checkSource(pkg, path, text) {
  const rule = rules[pkg];
  if (!rule) return [];
  const violations = [];
  for (const imp of extractImports(text)) {
    const reason = rule(imp);
    if (reason) violations.push(`${path}:${imp.line}: ${reason} (imports '${imp.spec}')`);
  }
  return violations;
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.(ts|tsx|mts|cts)$/.test(name)) yield full;
  }
}

export function checkBoundaries(repoRoot = root) {
  const violations = [];
  for (const pkg of Object.keys(rules)) {
    const src = join(repoRoot, 'packages', pkg, 'src');
    let files;
    try {
      files = [...walk(src)];
    } catch {
      continue;
    }
    for (const file of files) {
      violations.push(...checkSource(pkg, relative(repoRoot, file), readFileSync(file, 'utf8')));
    }
  }
  return violations;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const violations = checkBoundaries();
  for (const v of violations) console.error(v);
  process.exitCode = violations.length > 0 ? 1 : 0;
}
