\set ON_ERROR_STOP on
BEGIN;
GRANT SELECT, INSERT ON medstock.traslados, medstock.lineas_traslado, medstock.autorizaciones_traslado TO :"rol_api";
COMMIT;
