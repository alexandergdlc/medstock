\set ON_ERROR_STOP on
BEGIN;
GRANT SELECT, INSERT ON medstock.politicas_planeamiento,medstock.interpretaciones_lote,
    medstock.propuestas_redistribucion,medstock.decisiones_redistribucion TO :"rol_api";
GRANT SELECT ON medstock.movimientos_planeamiento TO :"rol_api";
GRANT EXECUTE ON FUNCTION medstock.vence_operativo(text,text,text,date) TO :"rol_api";
COMMIT;
