\set ON_ERROR_STOP on
BEGIN;
GRANT SELECT, INSERT ON medstock.reservas, medstock.reservas_lote,
    medstock.consumos_reserva, medstock.cierres_reserva TO :"rol_api";
GRANT SELECT ON medstock.remanentes_reserva, medstock.compromisos_vigentes TO :"rol_api";
COMMIT;
