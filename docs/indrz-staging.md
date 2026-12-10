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
| URL | `https://wayfinding-sdk.solstice.krakowski.cloud` (local network only: the name resolves to the host's LAN address) |
| Cluster | the single-node k3s cluster on `solstice`, namespace `indrz-staging` |
| Certificate | traefik's default wildcard certificate for `*.solstice.krakowski.cloud` |
| Secrets | Secret `indrz-env` in the namespace (database password, Django secret key, admin password), generated on the host by `mk-secrets.sh`. The read-only API token is in `k8s-token.env`, mode 600, in `/mnt/pool/cloud-services/projects/indrz-staging` on the host. None is committed or printed. |
| Workloads | `db` (PostGIS and pgRouting, 5 GiB volume), `api` (Django, non-root, development server), `nginx` (read paths only, CORS), `registry` (build-time helper) |

nginx passes only `/api/v1/` `buildings`, `floor`, `space`, `poi`, `search` and `directions`, and only `GET`, `HEAD` and `OPTIONS`. Everything else answers 404 or 405, the Django admin included. Every API request needs the token. The INDRZ frontend and GeoServer are not run.

## Image and deployment (GitOps)

The API image is built by `.github/workflows/build-image.yml`: it fetches the pinned upstream commit, builds the upstream Dockerfile, adds `Dockerfile.overlay` and pushes `ghcr.io/martinkrakowski/indrz-staging-api` (amd64) by digest. A push to `main` that touches `packages/adapter-indrz/staging/` or the workflow scans the image, writes an SBOM and signs it keyless. The full SPDX SBOM is attached to the image in GHCR as an OCI referrer (`oras discover ghcr.io/martinkrakowski/indrz-staging-api@<digest>`), because it is too large for a single public transparency-log entry; a signed attestation of type `https://github.com/martinkrakowski/wayfind-sdk/sbom-ref/v1` records its SHA-256 and referrer digest, so `cosign verify-attestation` plus a hash check proves the attached file belongs to the image; pull requests and manual runs build and scan only (a manual run is never signed, because the cluster's signature policy accepts only a `push` run on `main`). The run's job summary prints the digest.

The cluster takes the image through a pull request to `martinkrakowski/platform` that pins that digest in `apps/staging/indrz`; Flux applies it. Nothing deploys from CI. The manifests there replace the hand-applied ones in `k8s/` below (kept as the reference for the first start); the secret `indrz-env` is still created on the host by `mk-secrets.sh` and is not in either repository. To move to another upstream commit, change `INDRZ_COMMIT` in the workflow, the `FROM` line of `Dockerfile.overlay` and this document together.

## Files

`packages/adapter-indrz/staging/k8s/` holds the manifests (no secret values):

| File | Purpose |
|---|---|
| `00-namespace.yaml` | Namespace |
| `05-registry.yaml` | A plain registry the node pulls the API image from (see "Build the image") |
| `10-db.yaml` | Database init ConfigMap, volume claim, deployment, service |
| `20-api.yaml`, `25-init-job.yaml` | API deployment; one-off migrate, collect-static and admin-user job |
| `30-nginx.yaml` | nginx config, deployment, service |
| `40-ingressroute.yaml` | traefik route, TLS from the default store |
| `mk-secrets.sh` | Creates `indrz-env` with random values; leaves an existing one alone |

`packages/adapter-indrz/staging/` also holds the earlier Docker Compose files (`compose.yaml`, `Dockerfile.overlay`, `nginx.conf`, `initdb/`, `mkenv.sh`). `Dockerfile.overlay` is still how the image is built. `scripts/greenfield-to-indrz-sql.mjs` makes the SQL that loads the venue.

## First start

Needs `kubectl` access to the cluster and Docker on the host. On the host, in `/mnt/pool/cloud-services/projects/indrz-staging`, with `src` checked out at `3769233fe2013ecd58d98032b44c96fc84fe7da1` (see the clone step below):

```sh
git clone https://github.com/indrz/indrz-be.git src && git -C src checkout 3769233fe2013ecd58d98032b44c96fc84fe7da1
kubectl apply -f k8s/00-namespace.yaml -f k8s/05-registry.yaml
bash k8s/mk-secrets.sh
kubectl apply -f k8s/10-db.yaml && kubectl -n indrz-staging rollout status deploy/db
```

### Build the image (hand-built path, before the pipeline)

With the pipeline in place the node pulls the signed image from GHCR and none of this is needed. The node cannot pull a private image from an external registry without credentials, so the image goes to the namespace's registry, reached on the node's loopback through its NodePort:

```sh
PORT=$(kubectl -n indrz-staging get svc registry -o jsonpath='{.spec.ports[0].nodePort}')   # 31939 here
docker build -t indrz-staging/api:3769233 -f src/devops/docker/local/indrz_api/Dockerfile src
docker build -t 127.0.0.1:$PORT/indrz-staging-api:3769233 -f Dockerfile.overlay .
docker push 127.0.0.1:$PORT/indrz-staging-api:3769233
```

If the NodePort differs from the one in `20-api.yaml` and `25-init-job.yaml`, edit the image line in both. The registry keeps its images in an `emptyDir`: if its pod restarts, push again (a node that already has the image keeps running it).

### Start

```sh
kubectl apply -f k8s/25-init-job.yaml && kubectl -n indrz-staging wait --for=condition=complete job/api-init --timeout=240s
kubectl apply -f k8s/20-api.yaml -f k8s/30-nginx.yaml -f k8s/40-ingressroute.yaml
```

Load the venue from a checkout of this repository:

```sh
node packages/adapter-indrz/scripts/greenfield-to-indrz-sql.mjs --out /tmp/load.sql
ssh <host> 'kubectl -n indrz-staging exec -i deploy/db -- sh -c "psql -v ON_ERROR_STOP=1 -U \$POSTGRES_USER -d \$POSTGRES_DB -q"' < /tmp/load.sql
```

The loader deletes and recreates the venue, so running it again resets the data. The venue was moved from mid-ocean to Downsview, Toronto (see `GREENFIELD_COMMONS_ORIGIN`), so a staging server loaded earlier still holds the old coordinates: run the loader again, then re-record `packages/adapter-indrz/test/fixtures/recorded/` with `scripts/record-fixtures.mjs`. The committed recordings are live responses and still carry the old coordinates until someone with access to the server does that.

Make the read-only token: create a user that is neither staff nor superuser and give it a DRF token with `kubectl -n indrz-staging exec -i deploy/api -- python3 manage.py shell`. Write the key to `k8s-token.env` on the host and nowhere else.

## Day to day

```sh
kubectl -n indrz-staging get pods
kubectl -n indrz-staging logs deploy/api --tail 50
kubectl -n indrz-staging scale deploy/api deploy/nginx --replicas=0   # stop (data kept); use 1 to start
```

Every command names the namespace; nothing here touches another one.

## Reset

- **Data only:** run the loader again.
- **Everything:** `kubectl delete namespace indrz-staging` removes the workloads, secrets and the volume (the volume's reclaim policy is Delete). Repeat "First start".

## Running the adapter checks

```sh
export INDRZ_TOKEN=<read it from k8s-token.env on the host>
npx vitest run packages/adapter-indrz/test/live.contract.test.ts
```

With only `INDRZ_TOKEN` set the live test uses the staging URL and building 1; set `INDRZ_BASE_URL` to test another server. To record fresh responses, put a `recorded/queries.json` next to `scripts/` (see the header of `record-fixtures.mjs`), run the script with `INDRZ_BASE_URL` and `INDRZ_TOKEN`, and move the files into `packages/adapter-indrz/test/fixtures/recorded/`.

## Quirks of this INDRZ version, for whoever deploys it

- The commit ships a `.initialized` marker, so the container's first-start step (migrate, collect static, create the admin user) is skipped. The `api-init` job runs those three commands.
- With `DEBUG=False` the settings import `sentry_sdk`, which is not in the requirements. `Dockerfile.overlay` installs it.
- The compose file in the repository points at a database init folder that is not in the checkout, and publishes ports 5432, 8000, 8080, 3000 and 80. This deployment uses its own manifests instead.
- The routing queries read two tables in a `geodata` schema (a network table and a node table) that no migration creates. The loader creates them. The network table needs plain `LineString` geometry: the point-snapping queries reject a `MultiLineString`.
- A point-to-point request snaps with floor numbers used as the Z value, so the last stretch of a route to a point can land on the wrong level when the other level's network is nearer in plan. Prefer space and POI endpoints.
