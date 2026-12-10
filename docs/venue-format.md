# Venue format (schema 1)

A venue is one GeoJSON `FeatureCollection` with a top-level `wayfind` member. Every feature has `properties.kind` and `properties.id`. IDs are non-empty strings and unique across all kinds. Positions are `[lng, lat]` (WGS84), as in GeoJSON.

Validate a file with the CLI (`wayfind validate venue.json`) or in code with `validateVenue(input)`. `parseVenue(input)` validates, applies the defaults below and throws `VenueValidationError` when any issue has error severity.

## The `wayfind` member

| Property | Type | Required | Notes |
|---|---|---|---|
| `schema` | `1` | yes | The only supported value. |
| `id` | string | yes | Venue identifier. |
| `name` | localised string | yes | |
| `defaultLevelId` | string | no | Must name a level. Default: the level with ordinal 0, else the lowest level. |
| `walkingSpeedMps` | number > 0 | no | Default `1.2`. |
| `attribution` | string | no | Shown by map UIs that support it. |

A **localised string** is a plain string, or an object mapping BCP 47 tags to strings (`{ "en": "Guest Services", "fr": "Service à la clientèle" }`). `localize(value, locales)` tries each requested locale, then its language part, then `en`, then the first key.

## Kinds

Unknown properties are allowed but produce an `unknown-property` warning, except inside `ext`. Put your own data in `ext` (an object) on kinds that offer it.

### `level`

Geometry: `Polygon` (the floor outline).

| Property | Type | Required | Notes |
|---|---|---|---|
| `ordinal` | integer | yes | Unique. 0 is the ground level; higher is up. |
| `name` | localised string | yes | |
| `shortName` | string | yes | For a level switcher, for example `L1`. |
| `ext` | object | no | |

### `space`

Geometry: `Polygon` or `MultiPolygon`, on one level.

| Property | Type | Required | Notes |
|---|---|---|---|
| `levelId` | string | yes | A level. |
| `category` | `unit`, `walkway`, `restroom`, `parking`, `nonpublic`, `other` | yes | |
| `name` | localised string | no | |
| `ext` | object | no | |

### `opening`

Geometry: `Point` (a door or entrance).

| Property | Type | Required | Notes |
|---|---|---|---|
| `levelId` | string | yes | |
| `spaceIds` | string[] (0 to 2) | yes | The spaces it joins. |
| `entrance` | boolean | no | Default `false`. `true` marks a way into the venue. |
| `name` | localised string | no | |
| `ext` | object | no | |

### `occupant`

Geometry: `null`. A tenant occupying one or more spaces.

| Property | Type | Required | Notes |
|---|---|---|---|
| `name` | localised string | yes | |
| `categories` | string[] | yes | Free-form tags. |
| `spaceIds` | string[] | yes | Spaces it occupies. |
| `description` | localised string | no | |
| `ext` | object | no | |

### `poi`

Geometry: `Point`. A point of interest that is not a tenant.

| Property | Type | Required | Notes |
|---|---|---|---|
| `levelId` | string | yes | |
| `name` | localised string | yes | |
| `categories` | string[] | yes | |
| `spaceId` | string | no | Route to this space's nodes. Without it, the router snaps to the nearest node on the level (within 50 m). |
| `ext` | object | no | |

### `node`

Geometry: `Point`. A vertex of the navigation graph.

| Property | Type | Required | Notes |
|---|---|---|---|
| `levelId` | string | yes | |
| `spaceId` | string | no | "Route here to reach this space." |
| `openingId` | string | no | "This node is that opening." |

### `edge`

Geometry: `LineString` between two nodes on the same level. The first and last coordinates must equal the positions of `from` and `to` to within 0.1 m.

| Property | Type | Required | Default | Notes |
|---|---|---|---|---|
| `from`, `to` | string | yes | | Nodes. |
| `accessible` | boolean | no | `true` | `false` for a step or a steep slope. |
| `oneway` | boolean | no | `false` | `true` allows `from` to `to` only. |
| `costFactor` | number > 0 | no | `1` | Multiplies the walking time. |

### `connector`

Geometry: `null`. A stair, escalator, elevator or ramp joining levels.

| Property | Type | Required | Default |
|---|---|---|---|
| `type` | `stairs`, `escalator`, `elevator`, `ramp` | yes | |
| `nodeIds` | string[] (2 or more) | yes | Each node on a different level. |
| `direction` | `both`, `up`, `down` | no | `both` |
| `accessible` | boolean | no | `true` for elevator and ramp, `false` for stairs and escalator |
| `costS` | number >= 0 | no | Per level traversed: stairs 20, escalator 15, elevator 30, ramp 10 |
| `name` | localised string | no | |

## Validation codes

Errors make `parseVenue` throw; warnings do not.

| Code | Severity | Fix |
|---|---|---|
| `not-a-feature-collection` | error | The root must be `{ "type": "FeatureCollection", "features": [...] }`. |
| `missing-meta` | error | Add the top-level `wayfind` object. |
| `unsupported-schema` | error | Set `wayfind.schema` to `1`. |
| `invalid-feature` | error | Make the entry a GeoJSON `Feature` with a `properties` object. |
| `unknown-kind` | error | Use one of the kinds above. |
| `missing-property` | error | Add the required property named in the message. |
| `invalid-property` | error | Correct the value's type or range. |
| `invalid-geometry` | error | Use the geometry type the kind requires, with closed rings and valid coordinates. |
| `duplicate-id` | error | Give every feature a distinct `id`. |
| `dangling-reference` | error | Point the reference at an existing feature of the right kind. |
| `no-levels` | error | Add at least one `level` feature. |
| `duplicate-ordinal` | error | Give each level its own `ordinal`. |
| `edge-endpoint-mismatch` | error | Make the line's end points match the nodes' positions within 0.1 m. |
| `edge-crosses-levels` | error | Join nodes on one level; use a connector between levels. |
| `connector-levels` | error | List at least two nodes, each on a different level. |
| `unknown-property` | warning | Remove the property or move it into `ext`. |
| `unreachable-node` | warning | Connect the node with an edge or connector, or delete it. |
| `space-without-node` | warning | Add a node with `spaceId` set to the space, or accept that it cannot be routed to. |

## Minimal example

One level, three spaces, one entrance, one tenant. Walk from the door to the shop: `door` to `cafe`. This example is parsed and routed by the test suite.

```json
{
  "type": "FeatureCollection",
  "wayfind": {
    "schema": 1,
    "id": "tiny-venue",
    "name": "Tiny Venue"
  },
  "features": [
    {
      "type": "Feature",
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [
              0,
              0
            ],
            [
              0.0003,
              0
            ],
            [
              0.0003,
              0.0001
            ],
            [
              0,
              0.0001
            ],
            [
              0,
              0
            ]
          ]
        ]
      },
      "properties": {
        "kind": "level",
        "id": "ground",
        "ordinal": 0,
        "name": "Ground",
        "shortName": "G"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [
              0,
              0
            ],
            [
              0.0001,
              0
            ],
            [
              0.0001,
              0.0001
            ],
            [
              0,
              0.0001
            ],
            [
              0,
              0
            ]
          ]
        ]
      },
      "properties": {
        "kind": "space",
        "id": "lobby",
        "levelId": "ground",
        "category": "walkway",
        "name": "Lobby"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [
              0.0001,
              0
            ],
            [
              0.0002,
              0
            ],
            [
              0.0002,
              0.0001
            ],
            [
              0.0001,
              0.0001
            ],
            [
              0.0001,
              0
            ]
          ]
        ]
      },
      "properties": {
        "kind": "space",
        "id": "corridor",
        "levelId": "ground",
        "category": "walkway",
        "name": "Corridor"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [
              0.0002,
              0
            ],
            [
              0.0003,
              0
            ],
            [
              0.0003,
              0.0001
            ],
            [
              0.0002,
              0.0001
            ],
            [
              0.0002,
              0
            ]
          ]
        ]
      },
      "properties": {
        "kind": "space",
        "id": "shop",
        "levelId": "ground",
        "category": "unit"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "Point",
        "coordinates": [
          0,
          5e-05
        ]
      },
      "properties": {
        "kind": "opening",
        "id": "door",
        "levelId": "ground",
        "spaceIds": [
          "lobby"
        ],
        "entrance": true
      }
    },
    {
      "type": "Feature",
      "geometry": null,
      "properties": {
        "kind": "occupant",
        "id": "cafe",
        "name": "Corner Caf\u00e9",
        "categories": [
          "food"
        ],
        "spaceIds": [
          "shop"
        ]
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "Point",
        "coordinates": [
          0,
          5e-05
        ]
      },
      "properties": {
        "kind": "node",
        "id": "n-door",
        "levelId": "ground",
        "openingId": "door"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "Point",
        "coordinates": [
          5e-05,
          5e-05
        ]
      },
      "properties": {
        "kind": "node",
        "id": "n-lobby",
        "levelId": "ground",
        "spaceId": "lobby"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "Point",
        "coordinates": [
          0.00015,
          5e-05
        ]
      },
      "properties": {
        "kind": "node",
        "id": "n-corridor",
        "levelId": "ground",
        "spaceId": "corridor"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "Point",
        "coordinates": [
          0.00025,
          5e-05
        ]
      },
      "properties": {
        "kind": "node",
        "id": "n-shop",
        "levelId": "ground",
        "spaceId": "shop"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            0,
            5e-05
          ],
          [
            5e-05,
            5e-05
          ]
        ]
      },
      "properties": {
        "kind": "edge",
        "id": "e1",
        "from": "n-door",
        "to": "n-lobby"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            5e-05,
            5e-05
          ],
          [
            0.00015,
            5e-05
          ]
        ]
      },
      "properties": {
        "kind": "edge",
        "id": "e2",
        "from": "n-lobby",
        "to": "n-corridor"
      }
    },
    {
      "type": "Feature",
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            0.00015,
            5e-05
          ],
          [
            0.00025,
            5e-05
          ]
        ]
      },
      "properties": {
        "kind": "edge",
        "id": "e3",
        "from": "n-corridor",
        "to": "n-shop"
      }
    }
  ]
}
```
