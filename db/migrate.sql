\set ON_ERROR_STOP on

BEGIN;
SELECT pg_advisory_xact_lock(730005);
CREATE SCHEMA IF NOT EXISTS medstock;
CREATE TABLE IF NOT EXISTS medstock.migraciones (
    version integer PRIMARY KEY CHECK (version > 0),
    aplicada_en timestamptz NOT NULL DEFAULT now()
);

SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 1
) AS aplicar_001
\gset
\if :aplicar_001
    \ir migrations/001_sedes_ubicaciones.sql
    INSERT INTO medstock.migraciones (version) VALUES (1);
\endif
COMMIT;
