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
SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 2
) AS aplicar_002
\gset
\if :aplicar_002
    \ir migrations/002_acceso.sql
    INSERT INTO medstock.migraciones (version) VALUES (2);
\endif
SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 3
) AS aplicar_003
\gset
\if :aplicar_003
    \ir migrations/003_inventario.sql
    INSERT INTO medstock.migraciones (version) VALUES (3);
\endif
SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 4
) AS aplicar_004
\gset
\if :aplicar_004
    \ir migrations/004_solicitudes.sql
    INSERT INTO medstock.migraciones (version) VALUES (4);
\endif
SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 5
) AS aplicar_005
\gset
\if :aplicar_005
    \ir migrations/005_despachos.sql
    INSERT INTO medstock.migraciones (version) VALUES (5);
\endif
SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 6
) AS aplicar_006
\gset
\if :aplicar_006
    \ir migrations/006_reservas.sql
    INSERT INTO medstock.migraciones (version) VALUES (6);
\endif
SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 7
) AS aplicar_007
\gset
\if :aplicar_007
    \ir migrations/007_solicitudes_traslado.sql
    INSERT INTO medstock.migraciones (version) VALUES (7);
\endif
SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 8
) AS aplicar_008
\gset
\if :aplicar_008
    \ir migrations/008_faltantes_traslado.sql
    INSERT INTO medstock.migraciones (version) VALUES (8);
\endif

SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 9
) AS aplicar_009
\gset
\if :aplicar_009
    \ir migrations/009_devoluciones.sql
    INSERT INTO medstock.migraciones (version) VALUES (9);
\endif

SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 10
) AS aplicar_010
\gset
\if :aplicar_010
    \ir migrations/010_controles.sql
    INSERT INTO medstock.migraciones (version) VALUES (10);
\endif

SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 11
) AS aplicar_011
\gset
\if :aplicar_011
    \ir migrations/011_planeamiento.sql
    INSERT INTO medstock.migraciones (version) VALUES (11);
\endif

SELECT NOT EXISTS (
    SELECT 1 FROM medstock.migraciones WHERE version = 12
) AS aplicar_012
\gset
\if :aplicar_012
    \ir migrations/012_cuota_ayuda.sql
    INSERT INTO medstock.migraciones (version) VALUES (12);
\endif

COMMIT;
