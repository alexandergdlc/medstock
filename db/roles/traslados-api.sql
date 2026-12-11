\set ON_ERROR_STOP on
BEGIN;
GRANT SELECT, INSERT ON medstock.traslados, medstock.lineas_traslado, medstock.autorizaciones_traslado TO :"rol_api";
GRANT SELECT, INSERT ON medstock.expediciones_traslado, medstock.lotes_expedidos,
    medstock.recepciones_traslado, medstock.lotes_recibidos_traslado TO :"rol_api";
GRANT SELECT ON medstock.transito_traslados TO :"rol_api";
GRANT SELECT, INSERT ON medstock.faltantes_traslado, medstock.ajustes_transito TO :"rol_api";
COMMIT;
