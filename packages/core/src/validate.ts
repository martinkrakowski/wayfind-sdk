import { distanceM } from './geo.js';
import type { FeatureKind, IssueCode, LngLat, ValidationIssue, ValidationReport } from './types.js';

type Rec = { readonly [key: string]: unknown };
type Check = (value: unknown) => boolean;
type Checks = { readonly [key: string]: Check };

interface KindSpec {
  readonly geometry: readonly string[];
  readonly required: Checks;
  readonly optional: Checks;
}

/** A feature that passed structural checks (`valid`) or at least has a usable kind and id. */
interface Entry {
  readonly kind: FeatureKind;
  readonly id: string;
  readonly props: Rec;
  readonly geometry: Rec | null;
  valid: boolean;
}

const ENDPOINT_TOLERANCE_M = 0.1;

// ---- Primitive checks ----
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isString: Check = (v) => typeof v === 'string';
const isBool: Check = (v) => typeof v === 'boolean';
const isInt: Check = (v) => typeof v === 'number' && Number.isInteger(v);
const isPositive: Check = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isNonNegative: Check = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isExt: Check = isRecord;
const isIdArray: Check = (v) => Array.isArray(v) && v.every(isId);
const isStringArray: Check = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isLocalized: Check = (v) => {
  if (typeof v === 'string') return true;
  return isRecord(v) && Object.keys(v).length > 0 && Object.values(v).every((x) => typeof x === 'string');
};
const oneOf =
  (...allowed: readonly string[]): Check =>
  (v) =>
    typeof v === 'string' && allowed.includes(v);

// ---- Geometry checks ----
const isPosition = (v: unknown): boolean =>
  Array.isArray(v) &&
  v.length >= 2 &&
  typeof v[0] === 'number' &&
  typeof v[1] === 'number' &&
  Math.abs(v[0]) <= 180 &&
  Math.abs(v[1]) <= 90;

const isLine = (v: unknown): boolean => Array.isArray(v) && v.length >= 2 && v.every(isPosition);

function isRing(v: unknown): boolean {
  if (!Array.isArray(v) || v.length < 4 || !v.every(isPosition)) return false;
  const first = v[0] as number[];
  const last = v[v.length - 1] as number[];
  return first[0] === last[0] && first[1] === last[1];
}

const isPolygon = (v: unknown): boolean => Array.isArray(v) && v.length >= 1 && v.every(isRing);
const isMultiPolygon = (v: unknown): boolean => Array.isArray(v) && v.length >= 1 && v.every(isPolygon);

const COORDINATE_CHECKS: { readonly [type: string]: Check } = {
  Point: isPosition,
  LineString: isLine,
  Polygon: isPolygon,
  MultiPolygon: isMultiPolygon,
};

/** Returns a problem description, or undefined when the geometry suits the kind. */
function geometryProblem(geometry: unknown, allowed: readonly string[]): string | undefined {
  if (geometry === null) return allowed.includes('null') ? undefined : 'geometry is null';
  if (!isRecord(geometry) || typeof geometry.type !== 'string') return 'geometry is missing or malformed';
  if (!allowed.includes(geometry.type)) {
    return `geometry type ${geometry.type} is not allowed (expected ${allowed.join(' or ')})`;
  }
  const check = COORDINATE_CHECKS[geometry.type];
  return check?.(geometry.coordinates) === true ? undefined : `${geometry.type} coordinates are invalid`;
}

// ---- Per-kind property schemas ----
const SPACE_CATEGORIES = ['unit', 'walkway', 'restroom', 'parking', 'nonpublic', 'other'] as const;
const CONNECTOR_TYPES = ['stairs', 'escalator', 'elevator', 'ramp'] as const;

const SPECS: { readonly [K in FeatureKind]: KindSpec } = {
  level: {
    geometry: ['Polygon'],
    required: { ordinal: isInt, name: isLocalized, shortName: isString },
    optional: { ext: isExt },
  },
  space: {
    geometry: ['Polygon', 'MultiPolygon'],
    required: { levelId: isId, category: oneOf(...SPACE_CATEGORIES) },
    optional: { name: isLocalized, ext: isExt },
  },
  opening: {
    geometry: ['Point'],
    required: { levelId: isId, spaceIds: (v) => isIdArray(v) && (v as unknown[]).length <= 2 },
    optional: { entrance: isBool, name: isLocalized, ext: isExt },
  },
  occupant: {
    geometry: ['null'],
    required: { name: isLocalized, categories: isStringArray, spaceIds: isIdArray },
    optional: { description: isLocalized, ext: isExt },
  },
  node: {
    geometry: ['Point'],
    required: { levelId: isId },
    optional: { spaceId: isId, openingId: isId },
  },
  edge: {
    geometry: ['LineString'],
    required: { from: isId, to: isId },
    optional: { accessible: isBool, oneway: isBool, costFactor: isPositive },
  },
  connector: {
    geometry: ['null'],
    required: { type: oneOf(...CONNECTOR_TYPES), nodeIds: isIdArray },
    optional: { direction: oneOf('both', 'up', 'down'), accessible: isBool, costS: isNonNegative, name: isLocalized },
  },
  poi: {
    geometry: ['Point'],
    required: { levelId: isId, name: isLocalized, categories: isStringArray },
    optional: { spaceId: isId, ext: isExt },
  },
};

const KINDS = Object.keys(SPECS) as FeatureKind[];

const REF_FIELDS: { readonly [K in FeatureKind]?: readonly (readonly [field: string, target: FeatureKind])[] } = {
  space: [['levelId', 'level']],
  opening: [['levelId', 'level'], ['spaceIds', 'space']],
  occupant: [['spaceIds', 'space']],
  node: [['levelId', 'level'], ['spaceId', 'space'], ['openingId', 'opening']],
  edge: [['from', 'node'], ['to', 'node']],
  connector: [['nodeIds', 'node']],
  poi: [['levelId', 'level'], ['spaceId', 'space']],
};

// ---- Validation context ----
class Ctx {
  readonly issues: ValidationIssue[] = [];
  readonly entries: Entry[] = [];
  readonly byId = new Map<string, Entry>();

  error(code: IssueCode, message: string, featureId?: string): void {
    this.add('error', code, message, featureId);
  }

  warn(code: IssueCode, message: string, featureId?: string): void {
    this.add('warning', code, message, featureId);
  }

  private add(severity: 'error' | 'warning', code: IssueCode, message: string, featureId?: string): void {
    this.issues.push(featureId === undefined ? { severity, code, message } : { severity, code, message, featureId });
  }

  /** Valid entry of the given kind with this id, if any. */
  valid(id: unknown, kind: FeatureKind): Entry | undefined {
    const entry = typeof id === 'string' ? this.byId.get(id) : undefined;
    return entry?.valid === true && entry.kind === kind ? entry : undefined;
  }
}

/** Checks required and optional properties; warns about unknown ones. Returns true when none failed. */
function checkProps(
  ctx: Ctx,
  props: Rec,
  spec: Pick<KindSpec, 'required' | 'optional'>,
  known: readonly string[],
  where: string,
  featureId?: string,
): boolean {
  let ok = true;
  for (const [key, check] of Object.entries(spec.required)) {
    if (!(key in props)) {
      ctx.error('missing-property', `${where} is missing required property "${key}"`, featureId);
      ok = false;
    } else if (!check(props[key])) {
      ctx.error('invalid-property', `${where} has an invalid "${key}"`, featureId);
      ok = false;
    }
  }
  for (const [key, check] of Object.entries(spec.optional)) {
    if (props[key] !== undefined && !check(props[key])) {
      ctx.error('invalid-property', `${where} has an invalid "${key}"`, featureId);
      ok = false;
    }
  }
  for (const key of Object.keys(props)) {
    if (!(key in spec.required) && !(key in spec.optional) && !known.includes(key)) {
      ctx.warn('unknown-property', `${where} has unknown property "${key}"`, featureId);
    }
  }
  return ok;
}

// ---- Meta ----
const META_SPEC = {
  required: { id: isId, name: isLocalized },
  optional: { defaultLevelId: isId, walkingSpeedMps: isPositive, attribution: isString },
};

function checkMeta(ctx: Ctx, meta: unknown): void {
  if (!isRecord(meta)) {
    ctx.error('missing-meta', 'Top-level "wayfind" member is missing or not an object');
    return;
  }
  if (meta.schema !== 1) {
    ctx.error('unsupported-schema', `Unsupported schema ${JSON.stringify(meta.schema)}; expected 1`);
  }
  checkProps(ctx, meta, META_SPEC, ['schema'], 'Venue metadata');
}

// ---- Features ----
function describe(index: number, id: unknown): string {
  return isId(id) ? `Feature "${id}"` : `Feature at index ${index}`;
}

function checkFeature(ctx: Ctx, raw: unknown, index: number): void {
  if (!isRecord(raw) || raw.type !== 'Feature' || !isRecord(raw.properties)) {
    ctx.error('invalid-feature', `Feature at index ${index} is not a GeoJSON Feature with properties`);
    return;
  }
  const props = raw.properties;
  const where = describe(index, props.id);
  const kind = props.kind;
  if (typeof kind !== 'string') {
    ctx.error('missing-property', `${where} is missing "kind"`);
    return;
  }
  if (!KINDS.includes(kind as FeatureKind)) {
    ctx.error('unknown-kind', `${where} has unknown kind "${kind}"`, isId(props.id) ? props.id : undefined);
    return;
  }
  const id = props.id;
  if (!isId(id)) {
    ctx.error('missing-property', `${where} is missing a non-empty string "id"`);
    return;
  }
  const spec = SPECS[kind as FeatureKind];
  const propsOk = checkProps(ctx, props, spec, ['kind', 'id'], where, id);
  const problem = geometryProblem(raw.geometry, spec.geometry);
  if (problem !== undefined) ctx.error('invalid-geometry', `${where}: ${problem}`, id);
  const geometry = isRecord(raw.geometry) ? raw.geometry : null;
  ctx.entries.push({ kind: kind as FeatureKind, id, props, geometry, valid: propsOk && problem === undefined });
}

function indexEntries(ctx: Ctx): void {
  for (const entry of ctx.entries) {
    const existing = ctx.byId.get(entry.id);
    if (existing === undefined) {
      ctx.byId.set(entry.id, entry);
    } else {
      ctx.error('duplicate-id', `Duplicate id "${entry.id}" (${existing.kind} and ${entry.kind})`, entry.id);
      entry.valid = false;
    }
  }
}

// ---- Cross-feature rules ----
function checkLevels(ctx: Ctx): void {
  const levels = ctx.entries.filter((e) => e.kind === 'level');
  if (levels.length === 0) ctx.error('no-levels', 'The venue has no levels');
  const seen = new Map<number, string>();
  for (const level of levels) {
    const ordinal = level.props.ordinal;
    if (typeof ordinal !== 'number') continue;
    const other = seen.get(ordinal);
    if (other === undefined) seen.set(ordinal, level.id);
    else ctx.error('duplicate-ordinal', `Levels "${other}" and "${level.id}" share ordinal ${ordinal}`, level.id);
  }
}

function refIds(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === 'string');
  return typeof value === 'string' ? [value] : [];
}

function checkReference(ctx: Ctx, owner: string, field: string, target: FeatureKind, refId: string): void {
  const found = ctx.byId.get(refId);
  if (found === undefined) {
    ctx.error('dangling-reference', `"${owner}" ${field} refers to unknown id "${refId}"`, owner);
  } else if (found.kind !== target) {
    ctx.error('dangling-reference', `"${owner}" ${field} refers to "${refId}", which is a ${found.kind}, not a ${target}`, owner);
  }
}

function checkReferences(ctx: Ctx, meta: unknown): void {
  for (const entry of ctx.entries) {
    for (const [field, target] of REF_FIELDS[entry.kind] ?? []) {
      for (const refId of refIds(entry.props[field])) checkReference(ctx, entry.id, field, target, refId);
    }
  }
  if (isRecord(meta) && isId(meta.defaultLevelId)) {
    checkReference(ctx, 'wayfind', 'defaultLevelId', 'level', meta.defaultLevelId);
  }
}

function pointOfEntry(entry: Entry): LngLat | undefined {
  const c = entry.geometry?.coordinates;
  return Array.isArray(c) ? ([c[0], c[1]] as LngLat) : undefined;
}

function checkEdge(ctx: Ctx, edge: Entry): void {
  const from = ctx.valid(edge.props.from, 'node');
  const to = ctx.valid(edge.props.to, 'node');
  if (from === undefined || to === undefined) return;
  const line = (edge.geometry?.coordinates ?? []) as number[][];
  const ends: [string, Entry, number[] | undefined][] = [
    ['from', from, line[0]],
    ['to', to, line[line.length - 1]],
  ];
  for (const [label, node, coord] of ends) {
    const at = pointOfEntry(node);
    if (at !== undefined && coord !== undefined && distanceM(at, [coord[0] as number, coord[1] as number]) > ENDPOINT_TOLERANCE_M) {
      ctx.error('edge-endpoint-mismatch', `Edge "${edge.id}" ${label} end is more than ${ENDPOINT_TOLERANCE_M} m from node "${node.id}"`, edge.id);
    }
  }
  if (from.props.levelId !== to.props.levelId) {
    ctx.error('edge-crosses-levels', `Edge "${edge.id}" joins nodes on different levels`, edge.id);
  }
}

function checkConnector(ctx: Ctx, connector: Entry): void {
  const nodeIds = refIds(connector.props.nodeIds);
  if (nodeIds.length < 2) {
    ctx.error('connector-levels', `Connector "${connector.id}" needs at least two nodes`, connector.id);
    return;
  }
  const levels = new Set<unknown>();
  for (const nodeId of nodeIds) {
    const node = ctx.valid(nodeId, 'node');
    if (node === undefined) continue;
    if (levels.has(node.props.levelId)) {
      ctx.error('connector-levels', `Connector "${connector.id}" has two nodes on level "${String(node.props.levelId)}"`, connector.id);
      return;
    }
    levels.add(node.props.levelId);
  }
}

function checkGraph(ctx: Ctx): void {
  const connected = new Set<string>();
  for (const entry of ctx.entries) {
    if (!entry.valid) continue;
    if (entry.kind === 'edge') {
      checkEdge(ctx, entry);
      refIds([entry.props.from, entry.props.to]).forEach((id) => connected.add(id));
    } else if (entry.kind === 'connector') {
      checkConnector(ctx, entry);
      refIds(entry.props.nodeIds).forEach((id) => connected.add(id));
    }
  }
  for (const entry of ctx.entries) {
    if (entry.valid && entry.kind === 'node' && !connected.has(entry.id)) {
      ctx.warn('unreachable-node', `Node "${entry.id}" has no edge or connector`, entry.id);
    }
  }
}

function checkSpaceNodes(ctx: Ctx): void {
  const served = new Set<string>();
  for (const entry of ctx.entries) {
    if (entry.kind === 'node' && isId(entry.props.spaceId)) served.add(entry.props.spaceId);
  }
  for (const entry of ctx.entries) {
    const routable = entry.props.category === 'unit' || entry.props.category === 'restroom';
    if (entry.valid && entry.kind === 'space' && routable && !served.has(entry.id)) {
      ctx.warn('space-without-node', `Space "${entry.id}" has no node serving it`, entry.id);
    }
  }
}

/**
 * Validates raw venue GeoJSON against schema 1. Never throws; reports every issue it can find.
 * `ok` is true when no issue has error severity.
 */
export function validateVenue(input: unknown): ValidationReport {
  const ctx = new Ctx();
  if (!isRecord(input) || input.type !== 'FeatureCollection' || !Array.isArray(input.features)) {
    ctx.error('not-a-feature-collection', 'Input is not a GeoJSON FeatureCollection');
    return { ok: false, issues: ctx.issues };
  }
  checkMeta(ctx, input.wayfind);
  input.features.forEach((feature: unknown, index: number) => checkFeature(ctx, feature, index));
  indexEntries(ctx);
  checkLevels(ctx);
  checkReferences(ctx, input.wayfind);
  checkGraph(ctx);
  checkSpaceNodes(ctx);
  return { ok: !ctx.issues.some((i) => i.severity === 'error'), issues: ctx.issues };
}
