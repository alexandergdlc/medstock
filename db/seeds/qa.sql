\set ON_ERROR_STOP on

BEGIN;
DO $$
BEGIN
    IF current_database() NOT IN ('medstock_dev', 'medstock_qa') THEN
        RAISE EXCEPTION 'La semilla sintética requiere medstock_dev o medstock_qa';
    END IF;
END;
$$;

INSERT INTO medstock.sedes (id, nombre, zona_horaria) VALUES
    ('sede-01', 'Sede sintética 01', 'America/Lima'),
    ('sede-02', 'Sede sintética 02', 'America/Lima'),
    ('sede-03', 'Sede sintética 03', 'America/Lima')
ON CONFLICT (id) DO NOTHING;

INSERT INTO medstock.ubicaciones (sede_id, id, nombre)
SELECT id, 'farmacia-principal', 'Farmacia principal'
FROM medstock.sedes
WHERE id IN ('sede-01', 'sede-02', 'sede-03')
ON CONFLICT (sede_id, id) DO NOTHING;
COMMIT;
