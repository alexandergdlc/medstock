\set ON_ERROR_STOP on

BEGIN;
GRANT USAGE ON SCHEMA medstock TO :"rol_api";
GRANT SELECT ON medstock.servicios, medstock.asignaciones_servicio TO :"rol_api";
GRANT SELECT, INSERT ON medstock.solicitudes, medstock.lineas_solicitud,
    medstock.autorizaciones, medstock.lineas_autorizacion TO :"rol_api";
GRANT UPDATE (version) ON medstock.solicitudes TO :"rol_api";
COMMIT;
