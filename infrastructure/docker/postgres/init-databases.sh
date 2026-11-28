#!/bin/sh
# Runs once, on first start of an empty data volume. One user and one database
# per service; each user owns only its database and cannot connect to the others.
set -eu

create_db() {
  name="$1"; password="$2"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE ROLE ${name} LOGIN PASSWORD '${password}';
CREATE DATABASE ${name}_db OWNER ${name};
REVOKE ALL ON DATABASE ${name}_db FROM PUBLIC;
GRANT ALL ON DATABASE ${name}_db TO ${name};
SQL
}

create_db identity     "$IDENTITY_DB_PASSWORD"
create_db fleet        "$FLEET_DB_PASSWORD"
create_db booking      "$BOOKING_DB_PASSWORD"
create_db payment      "$PAYMENT_DB_PASSWORD"
create_db notification "$NOTIFICATION_DB_PASSWORD"
create_db assistant    "$ASSISTANT_DB_PASSWORD"
