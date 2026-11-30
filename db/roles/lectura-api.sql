\set ON_ERROR_STOP on

BEGIN;
GRANT USAGE ON SCHEMA medstock TO :"rol_api";
GRANT SELECT ON medstock.sedes, medstock.ubicaciones, medstock.trabajadores,
    medstock.identidades, medstock.asignaciones_sede TO :"rol_api";
COMMIT;
