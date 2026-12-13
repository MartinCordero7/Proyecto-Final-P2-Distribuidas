#!/bin/sh
set -eu

# Configure the three logins only through the isolated bootstrap process.
if [ -z "$PGPASSWORD" ] || [ -z "$POSTGRES_MIGRATION_PASSWORD" ] || [ -z "$POSTGRES_APP_PASSWORD" ] ||
   [ "$PGPASSWORD" = "$POSTGRES_MIGRATION_PASSWORD" ] ||
   [ "$PGPASSWORD" = "$POSTGRES_APP_PASSWORD" ] ||
   [ "$POSTGRES_MIGRATION_PASSWORD" = "$POSTGRES_APP_PASSWORD" ]; then
  echo 'PostgreSQL requiere tres contraseñas distintas y no vacías.' >&2
  exit 1
fi
if ! psql -Xq --no-password --single-transaction -v ON_ERROR_STOP=1 \
    -f /securetask/roles.sql >/dev/null 2>&1; then
  echo 'Falló la preparación de roles. Revisa la conexión de bootstrap y la base dedicada.' >&2
  exit 1
fi
echo 'Roles PostgreSQL preparados.'
