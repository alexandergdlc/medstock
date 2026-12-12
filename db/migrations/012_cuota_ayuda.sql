CREATE TABLE medstock.cuota_ayuda (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    dia date NOT NULL,
    iniciadas integer NOT NULL CHECK (iniciadas BETWEEN 0 AND 24),
    siguiente timestamptz NOT NULL
);

INSERT INTO medstock.cuota_ayuda (dia,iniciadas,siguiente)
VALUES ((statement_timestamp() AT TIME ZONE 'UTC')::date,0,'-infinity');

REVOKE ALL ON medstock.cuota_ayuda FROM PUBLIC;
