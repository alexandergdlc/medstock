\set ON_ERROR_STOP on

BEGIN;
GRANT SELECT ON medstock.saldo_lotes TO :"rol_api";
GRANT SELECT, INSERT ON medstock.propuestas_despacho, medstock.consentimientos_parciales,
    medstock.despachos, medstock.salidas_lote TO :"rol_api";
GRANT SELECT, INSERT ON medstock.devoluciones, medstock.evaluaciones_devolucion TO :"rol_api";
COMMIT;
