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

/**
 * Path (relative to `api/v1/`) of the directions request for one pair.
 * Every pair of kinds has a form on the server, in the order space, poi, point; the `reversed=true`
 * flag turns the route round when the caller's origin is the later kind.
 */
export function directionsPath(from: IndrzEndpoint, to: IndrzEndpoint, accessible: boolean): string {
  const type = accessible ? 1 : 0;
  if (from.kind === 'xyz' && to.kind === 'xyz') {
    return `directions/${plainPoint(from)}&${plainPoint(to)}&${type}/`;
  }
  if (from.kind === to.kind) {
    return `directions/${reference(from)}&${reference(to)}&type=${type}/`;
  }
  const reversed = KIND_RANK[from.kind] > KIND_RANK[to.kind];
  const [first, second] = reversed ? [to, from] : [from, to];
  // The server reads any `reversed=...` text, `false` included, as "reversed", so it is sent only when true.
  return `directions/${reference(first)}&${reference(second)}${reversed ? '&reversed=true' : ''}&type=${type}/`;
}
