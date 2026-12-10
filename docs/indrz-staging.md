# INDRZ staging server

A private INDRZ backend used to check `@wayfind-sdk/adapter-indrz` against a real server. It holds one invented venue (Greenfield Commons, levels L1 and L2) and nothing else. It is for testing only: it is not exposed to the internet and holds no real data.

Tested against INDRZ backend 3.1.5, commit `3769233fe2013ecd58d98032b44c96fc84fe7da1` (2026-05-03) of `https://github.com/indrz/indrz-be`, which mirrors the project's GitLab repository. That repository has no release tags, so the commit is the pin.

## Licence

The backend is under the Fair Core License, version 1.0, with an Apache-2.0 future licence (`FCL-1.0-ALv2`; copyright 2026 Michael Diener). It is not GPL or AGPL, and it is not copyleft. In short:

- Use, copying, modification and redistribution are allowed for any purpose except a "Competing Use": offering the software to others in a commercial product or service that substitutes for it or offers substantially the same functionality.
- Internal use and non-commercial research are named as permitted purposes. A private server run to test this SDK is internal use.
- The licence restricts disabling a licence-key mechanism if the software has one. This SDK touches none.
- Each version converts to Apache-2.0 on the second anniversary of its release.

Everything below talks to the server over HTTP or runs it unmodified in containers. This repository contains none of its source code and no schema dump. Read the licence file in the commit you deploy; this summary is not legal advice.

## Where it runs

| | |
|---|---|
| Host | `solstice` (the owner's server), directory `/mnt/pool/cloud-services/projects/indrz-staging` |
| Compose project | `indrz-staging` |
| Listen address | `127.0.0.1:8470` on the host only (nginx). No other port is published. |
| Reach it from a laptop | `ssh -N -L 18470:127.0.0.1:8470 <host>`, then `http://127.0.0.1:18470` |
| Secrets | `.env` in that directory, mode 600 (database password, Django secret key, admin password). The read-only API token is in `token.env`, mode 600. Neither is committed or printed. |
| Containers | `db` (PostGIS and pgRouting), `api` (Django, development server), `nginx` (CORS, read methods only) |

nginx answers `OPTIONS` itself with CORS headers and passes `GET` and `HEAD` only. The INDRZ frontend and GeoServer are not run; the API does not need them.

## Files in this repository

`packages/adapter-indrz/staging/` holds the deployment files, copied to the host directory above (they hold no secret):

| File | Purpose |
|---|---|
| `compose.yaml` | The three services. The database is not published. |
| `Dockerfile.overlay` | Adds one Python package the API image lacks (see "Quirks"). |
| `nginx.conf` | Read-only front with CORS. |
| `initdb/01-bootstrap.sql` | Creates the PostGIS and pgRouting extensions and the two schemas the server expects. |
| `mkenv.sh` | Writes `.env` with random secrets, mode 600, and leaves an existing one alone. |

`packages/adapter-indrz/scripts/greenfield-to-indrz-sql.mjs` turns the Greenfield Commons fixture into the SQL that loads the venue.

## First start

On the host, in `/mnt/pool/cloud-services/projects/indrz-staging`:

```sh
git clone https://github.com/indrz/indrz-be.git src
git -C src checkout 3769233fe2013ecd58d98032b44c96fc84fe7da1
# copy staging/* from this repository next to src/, then:
bash mkenv.sh
docker build -t indrz-staging/api:3769233 -f src/devops/docker/local/indrz_api/Dockerfile src
docker compose build api
docker compose up -d
docker compose exec -T api python3 manage.py migrate --noinput
docker compose exec -T api python3 manage.py collectstatic --noinput
docker compose exec -T api python3 manage.py create_superuser
```

Load the venue (from a checkout of this repository, then pipe it in):

```sh
node packages/adapter-indrz/scripts/greenfield-to-indrz-sql.mjs --out /tmp/load.sql
ssh <host> 'cd /mnt/pool/cloud-services/projects/indrz-staging && docker compose exec -T db psql -v ON_ERROR_STOP=1 -U indrz -d indrz -q' < /tmp/load.sql
```

The loader deletes and recreates the venue, so running it again is a reset of the data.

Make the read-only token: create a user that is neither staff nor superuser and give it a DRF token, in `manage.py shell` inside the `api` container. Write the key to `token.env` on the host and nowhere else.

## Day to day

```sh
cd /mnt/pool/cloud-services/projects/indrz-staging
docker compose ps                 # state
docker compose stop               # stop, keep data
docker compose start              # start again
docker compose logs --tail 50 api
docker compose down               # remove containers, keep volumes
```

Always run `docker compose` from that directory so only the `indrz-staging` project is touched. Do not use a global stop or prune on this host: other projects run there.

## Reset

- **Data only:** run the loader again (above).
- **Everything:** `docker compose down -v` removes this project's volumes (`indrz-staging_*` only), then repeat "First start". Nothing else on the host is affected.

## Running the adapter checks

```sh
ssh -N -L 18470:127.0.0.1:8470 <host> &
export INDRZ_BASE_URL=http://127.0.0.1:18470 INDRZ_TOKEN=<read it from token.env on the host> INDRZ_BUILDING_ID=1
npx vitest run packages/adapter-indrz/test/live.contract.test.ts
```

To record fresh responses, put a `recorded/queries.json` next to `scripts/` (see the header of `record-fixtures.mjs`), run the script, and move the files into `packages/adapter-indrz/test/fixtures/recorded/`. The recorded set holds only the invented venue's data.

## Quirks of this INDRZ version, for whoever deploys it

- The commit ships a `.initialized` marker, so the container's first-start step (migrate, collect static, create the admin user) is skipped. Run those three commands by hand as above.
- With `DEBUG=False` the settings import `sentry_sdk`, which is not in the requirements. `Dockerfile.overlay` installs it.
- The compose file in the repository points at a database init folder that is not in the checkout, and publishes ports 5432, 8000, 8080, 3000 and 80. This deployment uses its own compose file instead.
- The routing queries read two tables in a `geodata` schema (a network table and a node table) that no migration creates. The loader creates them. The network table needs plain `LineString` geometry: the point-snapping queries reject a `MultiLineString`.
- A point-to-point request snaps with floor numbers used as the Z value, so the last stretch of a route to a point can land on the wrong level when the other level's network is nearer in plan. Prefer space and POI endpoints.
