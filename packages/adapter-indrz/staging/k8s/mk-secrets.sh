#!/bin/bash
# Creates the `indrz-env` Secret in namespace indrz-staging with random values. Run on the host that
# has kubectl access; prints no secret value. Leaves an existing Secret alone.
set -euo pipefail
NS=indrz-staging
HOST_NAME=wayfinding-sdk.solstice.krakowski.cloud
if kubectl -n "$NS" get secret indrz-env >/dev/null 2>&1; then
  echo "indrz-env exists; leaving it"
  exit 0
fi
gen() { openssl rand -hex 24; }
kubectl -n "$NS" create secret generic indrz-env \
  --from-literal=POSTGRES_DB=indrz \
  --from-literal=POSTGRES_USER=indrz \
  --from-literal=POSTGRES_PASS="$(gen)" \
  --from-literal=POSTGRES_HOST=db \
  --from-literal=POSTGRES_PORT=5432 \
  --from-literal=SECRET_KEY="$(gen)$(gen)" \
  --from-literal=DEBUG=False \
  --from-literal=ALLOWED_HOSTS="localhost 127.0.0.1 api ${HOST_NAME}" \
  --from-literal=CSRF_TRUSTED_ORIGINS="https://${HOST_NAME}" \
  --from-literal=STATIC_URL=/static/ \
  --from-literal=STATIC_ROOT=/opt/data/static \
  --from-literal=STATIC_FOLDER=/staticfiles \
  --from-literal=MEDIA_URL=/media/ \
  --from-literal=MEDIA_ROOT=/opt/data/media \
  --from-literal=SENTRY_URL= \
  --from-literal=LOGFILE_DIR=/opt/data/logs \
  --from-literal=DJANGO_SUPERUSER_USERNAME=stagingadmin \
  --from-literal=DJANGO_SUPERUSER_EMAIL=staging@example.invalid \
  --from-literal=DJANGO_SUPERUSER_PASSWORD="$(gen)" >/dev/null
echo "indrz-env created"
