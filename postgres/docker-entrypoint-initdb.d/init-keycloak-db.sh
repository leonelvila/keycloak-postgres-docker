#!/bin/bash
set -e

# Runs only when Postgres starts with an empty data directory.
# The Keycloak role owns its own database and has no server-wide privileges.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -v kc_db="$KEYCLOAK_POSTGRES_DB" \
    -v kc_user="$KEYCLOAK_POSTGRES_USER" \
    -v kc_password="$KEYCLOAK_POSTGRES_PASSWORD" <<-'EOSQL'
    CREATE ROLE :"kc_user" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'kc_password';
    CREATE DATABASE :"kc_db" OWNER :"kc_user";
    REVOKE ALL ON DATABASE :"kc_db" FROM PUBLIC;
EOSQL
