\set ON_ERROR_STOP on
BEGIN;
GRANT SELECT, INSERT ON medstock.controles_lote, medstock.operaciones_control,
    medstock.decisiones_control, medstock.ejecuciones_control TO :"rol_api";
GRANT SELECT ON medstock.lotes_bloqueados, medstock.eventos_control TO :"rol_api";
GRANT EXECUTE ON FUNCTION medstock.huella_control(text,bigint,text,timestamptz,jsonb,text) TO :"rol_api";
COMMIT;
