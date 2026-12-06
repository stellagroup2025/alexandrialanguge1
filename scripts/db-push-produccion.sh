#!/usr/bin/env bash
# Aplica las migraciones pendientes (supabase/migrations) a la base de datos de
# producción. Pide la contraseña de la base de datos sin mostrarla y no la guarda.
# NO ejecuta supabase/seed.sql (datos ficticios sólo para local).
#
# Uso: bash scripts/db-push-produccion.sh <project-ref> <host-del-pooler>
#   El host está en Supabase → Connect → Direct → Session pooler,
#   por ejemplo aws-0-eu-central-1.pooler.supabase.com
set -euo pipefail

REF="${1:?Uso: bash scripts/db-push-produccion.sh <project-ref> <host-del-pooler>}"
HOST="${2:?Falta el host del pooler (Supabase → Connect → Session pooler)}"
cd "$(dirname "$0")/.."

read -rsp "Contraseña de la base de datos de producción (no se muestra): " PGPASS
echo
ENC=$(PGPASS="$PGPASS" node -e 'process.stdout.write(encodeURIComponent(process.env.PGPASS))')
unset PGPASS

supabase db push --db-url "postgresql://postgres.${REF}:${ENC}@${HOST}:5432/postgres"
