#!/bin/bash
# Generates the staging .env with random secrets (chmod 600). Runs on solstice; prints nothing secret.
set -euo pipefail
cd /mnt/pool/cloud-services/projects/indrz-staging
[[ -e .env ]] && { echo ".env exists; leaving it"; exit 0; }
umask 077
gen() { openssl rand -hex 24; }
{
  echo PROJECT_NAME=indrz-staging
  echo POSTGRES_DB=indrz
  echo POSTGRES_USER=indrz
  echo "POSTGRES_PASS=$(gen)"
  echo POSTGRES_HOST=db
  echo POSTGRES_PORT=5432
  echo "SECRET_KEY=$(gen)$(gen)"
  echo DEBUG=False
  echo "ALLOWED_HOSTS=localhost 127.0.0.1 api nginx"
  echo "CSRF_TRUSTED_ORIGINS=http://127.0.0.1:8470 http://localhost:8470"
  echo STATIC_URL=/static/
  echo STATIC_ROOT=/opt/data/static
  echo STATIC_FOLDER=/staticfiles
  echo MEDIA_URL=/media/
  echo MEDIA_ROOT=/opt/data/media
  echo SENTRY_URL=
  echo LOGFILE_DIR=/opt/data/logs
  echo DJANGO_SUPERUSER_USERNAME=stagingadmin
  echo DJANGO_SUPERUSER_EMAIL=staging@example.invalid
  echo "DJANGO_SUPERUSER_PASSWORD=$(gen)"
} > .env
chmod 600 .env
ls -l .env
