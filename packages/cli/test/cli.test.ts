import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { run, type CliIo } from '../src/cli.js';

const FIXTURE = new URL('../../fixtures/venues/harbour-mall.venue.geojson', import.meta.url);
const mall = (): { features: { properties: Record<string, unknown> }[] } =>
  JSON.parse(readFileSync(FIXTURE, 'utf8')) as { features: { properties: Record<string, unknown> }[] };

interface Result { code: number; out: string[]; err: string[] }

async function exec(argv: string[], files: Record<string, string>): Promise<Result> {
  const out: string[] = [];
  const err: string[] = [];
  const io: CliIo = {
    readFile: (path) => {
      const text = files[path];
      return text === undefined ? Promise.reject(new Error('ENOENT')) : Promise.resolve(text);
    },
    stdout: (line) => out.push(line),
    stderr: (line) => err.push(line),
  };
  return { code: await run(argv, io), out, err };
}

const good = { 'mall.json': JSON.stringify(mall()) };

function withWarning(): string {
  const venue = mall();
  const first = venue.features[0];
  if (first === undefined) throw new Error('empty fixture');
  first.properties.bogus = 1;
  return JSON.stringify(venue);
}

function broken(): string {
  const venue = mall();
  venue.features = venue.features.filter((f) => f.properties.kind !== 'level');
  return JSON.stringify(venue);
}

describe('cli', () => {
  it('validate on Harbour Mall exits 0 with 0 errors', async () => {
    const r = await exec(['validate', 'mall.json'], good);
    expect(r.code).toBe(0);
    expect(r.out.at(-1)).toMatch(/^0 errors, \d+ warnings$/);
  });

  it('validate on a broken venue exits 1 and lists each issue', async () => {
    const r = await exec(['validate', 'b.json'], { 'b.json': broken() });
    expect(r.code).toBe(1);
    const issues = r.out.slice(0, -1);
    expect(issues.length).toBeGreaterThan(0);
    for (const line of issues) expect(line).toMatch(/^(error|warning) [a-z-]+ /);
    expect(issues.some((l) => l.startsWith('error no-levels'))).toBe(true);
    expect(r.out.at(-1)).toMatch(/^[1-9]\d* errors, /);
  });

  it('--strict turns a warning into exit 1', async () => {
    const files = { 'w.json': withWarning() };
    expect((await exec(['validate', 'w.json'], files)).code).toBe(0);
    const strict = await exec(['validate', 'w.json', '--strict'], files);
    expect(strict.code).toBe(1);
    expect(strict.out.some((l) => l.startsWith('warning unknown-property'))).toBe(true);
  });

  it('--json prints only parseable JSON', async () => {
    const r = await exec(['validate', 'mall.json', '--json'], good);
    expect(r.out).toHaveLength(1);
    const report = JSON.parse(r.out[0] ?? '') as { ok: boolean; issues: unknown[] };
    expect(report.ok).toBe(true);
    const info = await exec(['info', 'mall.json', '--json'], good);
    expect(info.out).toHaveLength(1);
    expect(() => JSON.parse(info.out[0] ?? '')).not.toThrow();
  });

  it('info prints per-level space counts (14 and 7)', async () => {
    const r = await exec(['info', 'mall.json'], good);
    expect(r.code).toBe(0);
    expect(r.out.filter((l) => l.endsWith(': 14 spaces'))).toHaveLength(1);
    expect(r.out.filter((l) => l.endsWith(': 7 spaces'))).toHaveLength(1);
    expect(r.out.some((l) => l.startsWith('connectors: '))).toBe(true);
    const json = JSON.parse((await exec(['info', 'mall.json', '--json'], good)).out[0] ?? '') as {
      levels: { spaces: number }[];
    };
    expect(json.levels.map((l) => l.spaces)).toEqual([14, 7]);
  });

  it('info exits 1 on an invalid venue', async () => {
    expect((await exec(['info', 'b.json'], { 'b.json': broken() })).code).toBe(1);
  });

  it('missing file exits 2', async () => {
    const r = await exec(['validate', 'nope.json'], {});
    expect(r.code).toBe(2);
    expect(r.err[0]).toContain('nope.json');
  });

  it('invalid JSON exits 2', async () => {
    const r = await exec(['validate', 'x.json'], { 'x.json': '{not json' });
    expect(r.code).toBe(2);
    expect(r.err[0]).toContain('Invalid JSON');
  });

  it('unknown command exits 2 and prints usage', async () => {
    const r = await exec(['frobnicate'], {});
    expect(r.code).toBe(2);
    expect(r.err.join('\n')).toContain('Usage:');
  });

  it('--help and --version exit 0', async () => {
    expect((await exec(['--help'], {})).out.join('\n')).toContain('Usage:');
    expect((await exec(['--version'], {})).code).toBe(0);
    expect((await exec(['validate', '--bogus'], {})).code).toBe(2);
  });
});
