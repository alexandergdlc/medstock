\set ON_ERROR_STOP on
GRANT SELECT ON medstock.cuota_ayuda TO :"rol_api";
GRANT UPDATE (dia,iniciadas,siguiente) ON medstock.cuota_ayuda TO :"rol_api";
