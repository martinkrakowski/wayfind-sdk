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

/** Extracts import and re-export specifiers from TypeScript source. */
export function extractImports(text) {
  const found = [];
  const stripped = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).split('\n');
  const statement = /(?:^|[;\s}])(import|export)\s+(type\s+)?([^'";]*?)\s*from\s*['"]([^'"]+)['"]|(?:^|[;\s}])import\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/gm;
  const joined = stripped.map((l) => l.replace(/^\s*\/\/.*$/, '')).join('\n');
  for (const m of joined.matchAll(statement)) {
    const index = m.index ?? 0;
    const line = joined.slice(0, index).split('\n').length + (m[0].startsWith('\n') ? 1 : 0);
    if (m[4] !== undefined) {
      const clause = m[3] ?? '';
      const named = clause.match(/^\{([\s\S]*)\}$/);
      const allInline = named !== null && named[1].split(',').map((s) => s.trim()).filter(Boolean).every((s) => s.startsWith('type '));
      found.push({ spec: m[4], typeOnly: Boolean(m[2]) || allInline, line });
    } else {
      found.push({ spec: m[5] ?? m[6], typeOnly: false, line });
    }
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
