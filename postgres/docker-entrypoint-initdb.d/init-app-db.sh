#!/bin/bash
# Creates the finance app's own database and a role that owns that database and
# nothing else: not a superuser, and unable to create databases or roles.
#
# Postgres runs this only when its data directory is empty. app/README.md has
# the command for a server that already has data.
set -e

psql -v ON_ERROR_STOP=1 \
    -v app_db="$APP_POSTGRES_DB" \
    -v app_user="$APP_POSTGRES_USER" \
    -v app_password="$APP_POSTGRES_PASSWORD" \
    --username "${POSTGRES_USER:-postgres}" --dbname "${POSTGRES_DB:-postgres}" <<-'EOSQL'
    CREATE ROLE :"app_user" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_password';
    CREATE DATABASE :"app_db" OWNER :"app_user";
    REVOKE ALL ON DATABASE :"app_db" FROM PUBLIC;
EOSQL
