import { parseArgs } from 'node:util';
import {
  localize,
  parseVenue,
  validateVenue,
  type ValidationIssue,
  type ValidationReport,
  type Venue,
  type VenueCollection,
} from '@wayfind-sdk/core';
import { buildRenderGeometry, withRenderGeometry } from '@wayfind-sdk/core/render-geometry';

export interface CliIo {
  readFile(path: string): Promise<string>;
  /** Needed only by `build-venue`. */
  writeFile?(path: string, text: string): Promise<void>;
  stdout(line: string): void;
  stderr(line: string): void;
}

const VERSION = '0.0.0';

const USAGE = [
  'Usage:',
  '  wayfind validate <file> [--json] [--strict]',
  '  wayfind info <file> [--json]',
  '  wayfind build-venue <in> <out> [--tolerance <metres>] [--json]',
  '  wayfind --help',
  '  wayfind --version',
].join('\n');

class UsageError extends Error {}

interface Options {
  tolerance: number | undefined;
  json: boolean;
  strict: boolean;
  help: boolean;
  version: boolean;
}

interface Parsed {
  command: string | undefined;
  file: string | undefined;
  output: string | undefined;
  extra: number;
  options: Options;
}

function parseTolerance(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) throw new UsageError(`--tolerance must be a positive number of metres, got "${text}"`);
  return value;
}

function parse(argv: readonly string[]): Parsed {
  try {
    const { values, positionals } = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        json: { type: 'boolean', default: false },
        tolerance: { type: 'string' },
        strict: { type: 'boolean', default: false },
        help: { type: 'boolean', default: false },
        version: { type: 'boolean', default: false },
      },
    });
    return {
      command: positionals[0],
      file: positionals[1],
      output: positionals[2],
      extra: Math.max(0, positionals.length - 2),
      options: {
        tolerance: parseTolerance(values.tolerance),
        json: values.json === true,
        strict: values.strict === true,
        help: values.help === true,
        version: values.version === true,
      },
    };
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
}

function formatIssue(issue: ValidationIssue): string {
  const id = issue.featureId === undefined ? '' : ` ${issue.featureId}`;
  return `${issue.severity} ${issue.code}${id} ${issue.message}`;
}

function countBySeverity(report: ValidationReport): { errors: number; warnings: number } {
  const errors = report.issues.filter((i) => i.severity === 'error').length;
  return { errors, warnings: report.issues.length - errors };
}

async function loadJson(path: string, io: CliIo): Promise<unknown> {
  let text: string;
  try {
    text = await io.readFile(path);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new UsageError(`Cannot read ${path}: ${reason}`);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new UsageError(`Invalid JSON in ${path}`);
  }
}

function requireFile(parsed: Parsed): string {
  if (parsed.file === undefined || parsed.extra > 0) {
    throw new UsageError(`Expected exactly one file for "${parsed.command ?? ''}"`);
  }
  return parsed.file;
}

async function validateCommand(parsed: Parsed, io: CliIo): Promise<number> {
  const input = await loadJson(requireFile(parsed), io);
  const report = validateVenue(input);
  const { errors, warnings } = countBySeverity(report);
  const failed = errors > 0 || (parsed.options.strict && warnings > 0);
  if (parsed.options.json) {
    io.stdout(JSON.stringify(report));
  } else {
    for (const issue of report.issues) io.stdout(formatIssue(issue));
    io.stdout(`${errors} errors, ${warnings} warnings`);
  }
  return failed ? 1 : 0;
}

function levelSummaries(venue: Venue): { id: string; name: string; spaces: number }[] {
  return venue.levels.map((level) => ({
    id: level.id,
    name: localize(level.name) ?? level.id,
    spaces: venue.spacesOnLevel(level.id).length,
  }));
}

interface VenueInfo {
  id: string;
  name: string;
  levels: { id: string; name: string; spaces: number }[];
  totals: Record<string, number>;
}

function describeVenue(venue: Venue): VenueInfo {
  return {
    id: venue.meta.id,
    name: localize(venue.meta.name) ?? venue.meta.id,
    levels: levelSummaries(venue),
    totals: {
      occupants: venue.occupants.length,
      openings: venue.openings.length,
      nodes: venue.nodes.length,
      edges: venue.edges.length,
      connectors: venue.connectors.length,
    },
  };
}

function infoLines(venue: Venue): string[] {
  const info = describeVenue(venue);
  const lines = [`Venue: ${info.id} (${info.name})`, 'Levels:'];
  for (const level of info.levels) lines.push(`  ${level.id} (${level.name}): ${level.spaces} spaces`);
  for (const [key, value] of Object.entries(info.totals)) lines.push(`${key}: ${value}`);
  return lines;
}

async function infoCommand(parsed: Parsed, io: CliIo): Promise<number> {
  const input = await loadJson(requireFile(parsed), io);
  const report = validateVenue(input);
  if (!report.ok) {
    if (parsed.options.json) {
      io.stdout(JSON.stringify(report));
    } else {
      for (const issue of report.issues) io.stdout(formatIssue(issue));
      io.stdout(`${countBySeverity(report).errors} errors; cannot describe an invalid venue`);
    }
    return 1;
  }
  const venue = parseVenue(input as VenueCollection);
  if (parsed.options.json) {
    io.stdout(JSON.stringify(describeVenue(venue)));
  } else {
    for (const line of infoLines(venue)) io.stdout(line);
  }
  return 0;
}

/** `build-venue <in> <out>`: validate a venue and write it with its render geometry precomputed. */
async function buildVenueCommand(parsed: Parsed, io: CliIo): Promise<number> {
  const { file, output, extra } = parsed;
  if (file === undefined || output === undefined || extra > 1) throw new UsageError('Expected an input and an output file for "build-venue"');
  if (!io.writeFile) throw new UsageError('build-venue needs a way to write files');
  const input = await loadJson(file, io);
  const report = validateVenue(input);
  if (!report.ok) {
    for (const issue of report.issues) io.stdout(formatIssue(issue));
    io.stdout(`${countBySeverity(report).errors} errors; cannot build an invalid venue`);
    return 1;
  }
  const venue = parseVenue(input as VenueCollection);
  const section = buildRenderGeometry(venue, parsed.options.tolerance === undefined ? {} : { toleranceM: parsed.options.tolerance });
  await io.writeFile(output, JSON.stringify(withRenderGeometry(venue.source, section)));
  const counts = section.levels.map((level) => ({ level: level.levelId, units: level.units.length }));
  io.stdout(parsed.options.json ? JSON.stringify({ output, toleranceM: section.toleranceM, levels: counts }) : `Wrote ${output}: render geometry for ${counts.length} levels, ${counts.reduce((n, c) => n + c.units, 0)} spaces (tolerance ${section.toleranceM} m)`);
  return 0;
}

async function dispatch(parsed: Parsed, io: CliIo): Promise<number> {
  if (parsed.options.version) {
    io.stdout(VERSION);
    return 0;
  }
  if (parsed.options.help) {
    io.stdout(USAGE);
    return 0;
  }
  if (parsed.command === 'validate') return validateCommand(parsed, io);
  if (parsed.command === 'info') return infoCommand(parsed, io);
  if (parsed.command === 'build-venue') return buildVenueCommand(parsed, io);
  throw new UsageError(parsed.command === undefined ? 'Missing command' : `Unknown command "${parsed.command}"`);
}

/** Runs the CLI and resolves the process exit code: 0 ok, 1 validation failed, 2 usage or input error. */
export async function run(argv: readonly string[], io: CliIo): Promise<number> {
  try {
    return await dispatch(parse(argv), io);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    io.stderr(error.message);
    io.stderr(USAGE);
    return 2;
  }
}
