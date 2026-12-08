#!/bin/bash
# ===========================================================================
# Levanta el entorno de pruebas de PhysioTrack
# ---------------------------------------------------------------------------
#   1. PostgreSQL local (puerto 5433, por socket en /tmp/pgsock)
#   2. La base pt_app con el esquema del proyecto
#   3. Una imitación de la API de Supabase que sirve también los archivos
#
# Todo en un solo script porque los procesos en segundo plano no sobreviven
# entre sesiones: hay que montarlo y usarlo seguido.
#
#   ./test/levantar.sh [puerto]        por defecto 8099
# ===========================================================================
set -e

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROYECTO="$(dirname "$AQUI")"
PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}
SOCK=/tmp/pgsock
DATA=/tmp/pgdata
PUERTO=${1:-8099}

id pgtest >/dev/null 2>&1 || useradd -m pgtest
mkdir -p "$SOCK"; chmod 777 "$SOCK"

# --- PostgreSQL -----------------------------------------------------------
if ! su pgtest -c "psql -h $SOCK -p 5433 -U postgres -tAc 'select 1'" >/dev/null 2>&1; then
  if [ ! -f "$DATA/PG_VERSION" ]; then
    rm -rf "$DATA"; mkdir -p "$DATA"; chown pgtest "$DATA"
    su pgtest -c "$PGBIN/initdb -D $DATA -U postgres -A trust --locale=C --encoding=UTF8" >/dev/null 2>&1
  fi
  chown -R pgtest "$DATA"
  su pgtest -c "$PGBIN/pg_ctl -D $DATA -l $DATA/log -o \"-k $SOCK -p 5433 -c listen_addresses=''\" start" >/dev/null 2>&1
  sleep 3
fi
echo "PostgreSQL listo"

# --- Base de datos desde cero ---------------------------------------------
su pgtest -c "psql -h $SOCK -p 5433 -U postgres -q -c 'drop database if exists pt_app'" >/dev/null 2>&1
su pgtest -c "psql -h $SOCK -p 5433 -U postgres -q -c 'create database pt_app'" >/dev/null 2>&1

for f in "$AQUI/00-simular-supabase.sql" \
         "$PROYECTO/sql/01-esquema.sql" \
         "$PROYECTO/sql/02-funciones-paciente.sql"; do
  su pgtest -c "psql -h $SOCK -p 5433 -U postgres -d pt_app -v ON_ERROR_STOP=1 -q -f $f" \
    || { echo "FALLO al cargar $(basename "$f")"; exit 1; }
done
su pgtest -c "psql -h $SOCK -p 5433 -U postgres -d pt_app -q -c 'grant connect on database pt_app to anon, authenticated'" >/dev/null 2>&1
echo "Base pt_app creada con el esquema del proyecto"

# --- Imitación de Supabase -------------------------------------------------
pkill -f falso-supabase.py 2>/dev/null || true
sleep 1
cd "$AQUI"
PROYECTO="$PROYECTO" nohup python3 falso-supabase.py "$PUERTO" > /tmp/falso.log 2>&1 &
sleep 2

if curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$PUERTO/index.html" | grep -q 200; then
  echo "Servidor en http://127.0.0.1:$PUERTO"
  echo "  app del paciente: http://127.0.0.1:$PUERTO/index.html"
  echo "  panel del fisio:  http://127.0.0.1:$PUERTO/panel.html"
else
  echo "El servidor no responde"; cat /tmp/falso.log; exit 1
fi
