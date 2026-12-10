\set ON_ERROR_STOP on

BEGIN;
GRANT USAGE ON SCHEMA medstock TO :"rol_api";
GRANT SELECT, INSERT ON medstock.productos, medstock.presentaciones, medstock.lotes,
    medstock.recepciones, medstock.lineas_recepcion TO :"rol_api";
COMMIT;
