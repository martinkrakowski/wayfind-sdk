export type IndrzEndpoint =
  | { kind: 'space'; id: number }
  | { kind: 'poi'; id: number }
  | { kind: 'xyz'; x: number; y: number; floorNum: number };

const KIND_RANK = { space: 0, poi: 1, xyz: 2 } as const;

function reference(endpoint: IndrzEndpoint): string {
  if (endpoint.kind === 'xyz') {
    return `xyz=${endpoint.x.toFixed(2)},${endpoint.y.toFixed(2)},${endpoint.floorNum.toFixed(1)}`;
  }
  return `${endpoint.kind}=${endpoint.id}`;
}

function plainPoint(endpoint: { x: number; y: number; floorNum: number }): string {
  return `${endpoint.x.toFixed(2)},${endpoint.y.toFixed(2)},${endpoint.floorNum}`;
}

/** True when the server has a URL form for this pair. A space to a bare point has none. */
export function hasDirectForm(from: IndrzEndpoint, to: IndrzEndpoint): boolean {
  return from.kind === to.kind || Math.abs(KIND_RANK[from.kind] - KIND_RANK[to.kind]) === 1;
}

/**
 * Path (relative to `api/v1/`) of the directions request for one pair.
 * @throws RangeError when the pair has no direct form; see `hasDirectForm`.
 */
export function directionsPath(from: IndrzEndpoint, to: IndrzEndpoint, accessible: boolean): string {
  if (!hasDirectForm(from, to)) {
    throw new RangeError(`No directions form for ${from.kind} to ${to.kind}`);
  }
  const type = accessible ? 1 : 0;
  if (from.kind === 'xyz' && to.kind === 'xyz') {
    return `directions/${plainPoint(from)}&${plainPoint(to)}&${type}/`;
  }
  if (from.kind === to.kind) {
    return `directions/${reference(from)}&${reference(to)}&type=${type}/`;
  }
  const reversed = KIND_RANK[from.kind] > KIND_RANK[to.kind];
  const [first, second] = reversed ? [to, from] : [from, to];
  return `directions/${reference(first)}&${reference(second)}&reversed=${reversed}&type=${type}/`;
}
