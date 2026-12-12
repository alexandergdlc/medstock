\set ON_ERROR_STOP on

SELECT current_database() = 'medstock_vd01' AND
       NOT EXISTS (SELECT 1 FROM medstock.sedes) AS cargar_vd01
\gset
\if :cargar_vd01
\else
    \echo 'VD-01 requiere la base medstock_vd01 migrada y sin semillas.'
    SELECT 1 / 0;
\endif

BEGIN;
CREATE TEMP TABLE vd_sedes ON COMMIT DROP AS
SELECT n, 'sede-' || lpad(n::text, 2, '0') AS id FROM generate_series(1,50) n;
CREATE TEMP TABLE vd_productos ON COMMIT DROP AS
SELECT n, 'vd-' || lpad(n::text, 4, '0') AS id FROM generate_series(1,5000) n;

INSERT INTO medstock.sedes (id,nombre,zona_horaria)
SELECT id,'Sede VD-01 ' || n,'America/Lima' FROM vd_sedes;
INSERT INTO medstock.ubicaciones (sede_id,id,nombre)
SELECT id,'farmacia-principal','Farmacia principal' FROM vd_sedes;
INSERT INTO medstock.servicios (sede_id,id,nombre)
SELECT id,'servicio-vd01','Servicio sintético VD-01' FROM vd_sedes;

CREATE TEMP TABLE vd_actores ON COMMIT DROP AS
SELECT s.n AS sede_num, s.id AS sede, r.rol,
       'vd01-' || s.id || '-' || r.rol || '-' || lpad(i::text,2,'0') AS id
FROM vd_sedes s CROSS JOIN generate_series(1,40) i
CROSS JOIN (VALUES ('farmacia'),('solicitante')) r(rol);
INSERT INTO medstock.trabajadores (id) SELECT id FROM vd_actores;
INSERT INTO medstock.asignaciones_sede (trabajador_id,sede_id,rol)
SELECT id,sede,rol FROM vd_actores;
INSERT INTO medstock.asignaciones_servicio (sede_id,servicio_id,trabajador_id)
SELECT sede,'servicio-vd01',id FROM vd_actores WHERE rol='solicitante';

INSERT INTO medstock.productos (id,tipo,descripcion,unidad_base,fabricante)
SELECT id,'insumo','Insumo sintético VD-01 ' || n,'unidad','QA' FROM vd_productos;
INSERT INTO medstock.presentaciones (producto_id,id,factor)
SELECT id,'unidad',1 FROM vd_productos;
INSERT INTO medstock.lotes (producto_id,codigo,vence)
SELECT id,'VD-L' || i, CURRENT_DATE + 180 + i FROM vd_productos CROSS JOIN generate_series(1,10) i;

CREATE TEMP TABLE vd_recepciones ON COMMIT DROP AS
SELECT n, gen_random_uuid() AS id, ((n-1)%50)+1 AS sede_num,
       'VD-L' || (((n-1)/50)%10+1) AS lote FROM generate_series(1,5000) n;
INSERT INTO medstock.recepciones (id,sede_id,ubicacion_id,trabajador_id,clave,contenido,procedencia,documento,confirmada_en)
SELECT r.id,s.id,'farmacia-principal','vd01-' || s.id || '-farmacia-01',gen_random_uuid(),
       '{"semilla":"VD-01"}'::jsonb,'Proveedor sintético','VD01-R-' || r.n,
       now() - ((r.n-1)%90) * interval '1 day'
FROM vd_recepciones r JOIN vd_sedes s ON s.n=r.sede_num;
INSERT INTO medstock.lineas_recepcion
    (recepcion_id,numero,producto_id,lote,presentacion_id,cantidad_presentaciones,factor_aplicado,condicion)
SELECT r.id,i,'vd-' || lpad(((r.sede_num-1)*100+i)::text,4,'0'),r.lote,'unidad',100,1,
       CASE WHEN i=100 THEN 'cuarentena' ELSE 'utilizable' END
FROM vd_recepciones r CROSS JOIN generate_series(1,100) i;

DO $$
BEGIN
    IF (SELECT count(*) FROM medstock.sedes) <> 50
       OR (SELECT count(*) FROM medstock.productos) <> 5000
       OR (SELECT count(*) FROM medstock.lotes) <> 50000
       OR (SELECT count(*) FROM medstock.movimientos_planeamiento) <> 500000
    THEN RAISE EXCEPTION 'Conteos VD-01 incorrectos'; END IF;
END $$;
COMMIT;
ANALYZE;
