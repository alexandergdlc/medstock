CREATE TABLE medstock.devoluciones (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    despacho_id uuid NOT NULL,
    linea_id integer NOT NULL,
    lote text NOT NULL,
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    unidades integer NOT NULL CHECK (unidades BETWEEN 1 AND 1000000),
    origen text NOT NULL CHECK (length(btrim(origen)) BETWEEN 1 AND 240),
    causa text CHECK (length(btrim(causa)) BETWEEN 1 AND 240),
    evidencia text CHECK (length(btrim(evidencia)) BETWEEN 1 AND 240),
    registrada_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (despacho_id, clave),
    FOREIGN KEY (despacho_id, linea_id, lote)
        REFERENCES medstock.salidas_lote (despacho_id, linea_id, lote)
);

CREATE INDEX devoluciones_salida_idx ON medstock.devoluciones (despacho_id, linea_id, lote);

CREATE TABLE medstock.evaluaciones_devolucion (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    devolucion_id uuid NOT NULL REFERENCES medstock.devoluciones (id),
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    unidades integer NOT NULL CHECK (unidades BETWEEN 1 AND 1000000),
    decision text NOT NULL CHECK (decision IN ('liberar', 'rechazar', 'mantener')),
    motivo text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 1 AND 240),
    evidencia text NOT NULL CHECK (length(btrim(evidencia)) BETWEEN 1 AND 240),
    causa text CHECK (length(btrim(causa)) BETWEEN 1 AND 240),
    evaluada_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (devolucion_id, clave)
);

REVOKE ALL ON medstock.devoluciones, medstock.evaluaciones_devolucion FROM PUBLIC;

CREATE OR REPLACE VIEW medstock.saldo_lotes AS
WITH movimientos AS (
    SELECT r.sede_id, r.ubicacion_id, l.producto_id, l.lote, l.condicion,
           l.cantidad_base AS unidades, r.confirmada_en AS recepcion
    FROM medstock.recepciones r JOIN medstock.lineas_recepcion l ON l.recepcion_id = r.id
    UNION ALL
    SELECT d.sede_id, d.ubicacion_id, l.producto_id, l.lote, 'utilizable', -l.unidades::bigint, NULL
    FROM medstock.despachos d JOIN medstock.salidas_lote l ON l.despacho_id = d.id
    UNION ALL
    SELECT t.sede_origen, t.ubicacion_origen, l.producto_id, l.lote, 'utilizable', -l.unidades::bigint, NULL
    FROM medstock.traslados t JOIN medstock.lotes_expedidos l ON l.traslado_id = t.id
    UNION ALL
    SELECT t.sede_destino, t.ubicacion_destino, l.producto_id, l.lote, v.condicion, v.unidades, r.recibida_en
    FROM medstock.traslados t JOIN medstock.recepciones_traslado r ON r.traslado_id = t.id
    JOIN medstock.lotes_recibidos_traslado l ON l.recepcion_id = r.id
    CROSS JOIN LATERAL (VALUES ('utilizable',l.aceptadas::bigint), ('cuarentena',l.danadas::bigint)) v(condicion,unidades)
    WHERE v.unidades > 0
    UNION ALL
    SELECT d.sede_id, d.ubicacion_id, s.producto_id, r.lote, 'cuarentena', r.unidades::bigint, r.registrada_en
    FROM medstock.devoluciones r
    JOIN medstock.despachos d ON d.id = r.despacho_id
    JOIN medstock.salidas_lote s USING (despacho_id, linea_id, lote)
    UNION ALL
    SELECT d.sede_id, d.ubicacion_id, s.producto_id, r.lote, m.condicion, m.unidades, m.recepcion
    FROM medstock.evaluaciones_devolucion e
    JOIN medstock.devoluciones r ON r.id = e.devolucion_id
    JOIN medstock.despachos d ON d.id = r.despacho_id
    JOIN medstock.salidas_lote s USING (despacho_id, linea_id, lote)
    CROSS JOIN LATERAL (VALUES ('cuarentena',-e.unidades::bigint,NULL), ('utilizable',e.unidades::bigint,e.evaluada_en))
        m(condicion,unidades,recepcion)
    WHERE e.decision = 'liberar'
)
SELECT sede_id, ubicacion_id, producto_id, lote, condicion,
       sum(unidades)::bigint AS cantidad, min(recepcion) AS primera_recepcion
FROM movimientos
GROUP BY sede_id, ubicacion_id, producto_id, lote, condicion;
