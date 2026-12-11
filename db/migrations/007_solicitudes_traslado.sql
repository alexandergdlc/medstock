CREATE TABLE medstock.traslados (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sede_origen text NOT NULL,
    ubicacion_origen text NOT NULL,
    sede_destino text NOT NULL,
    ubicacion_destino text NOT NULL,
    solicitante_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    contenido jsonb NOT NULL,
    solicitada_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    CHECK ((sede_origen, ubicacion_origen) <> (sede_destino, ubicacion_destino)),
    FOREIGN KEY (sede_origen, ubicacion_origen) REFERENCES medstock.ubicaciones (sede_id, id),
    FOREIGN KEY (sede_destino, ubicacion_destino) REFERENCES medstock.ubicaciones (sede_id, id),
    UNIQUE (sede_destino, solicitante_id, clave)
);

CREATE TABLE medstock.lineas_traslado (
    traslado_id uuid NOT NULL REFERENCES medstock.traslados (id),
    producto_id text NOT NULL REFERENCES medstock.productos (id),
    unidades integer NOT NULL CHECK (unidades BETWEEN 1 AND 1000000),
    PRIMARY KEY (traslado_id, producto_id)
);

CREATE TABLE medstock.autorizaciones_traslado (
    traslado_id uuid PRIMARY KEY REFERENCES medstock.traslados (id),
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    autorizada_en timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX traslados_origen_idx ON medstock.traslados (sede_origen, solicitada_en);
CREATE INDEX traslados_destino_idx ON medstock.traslados (sede_destino, solicitada_en);
REVOKE ALL ON medstock.traslados, medstock.lineas_traslado, medstock.autorizaciones_traslado FROM PUBLIC;

CREATE TABLE medstock.expediciones_traslado (
    traslado_id uuid PRIMARY KEY REFERENCES medstock.traslados (id),
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    expedida_en timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE medstock.lotes_expedidos (
    traslado_id uuid NOT NULL REFERENCES medstock.expediciones_traslado (traslado_id),
    producto_id text NOT NULL,
    lote text NOT NULL,
    unidades integer NOT NULL CHECK (unidades > 0),
    PRIMARY KEY (traslado_id, producto_id, lote),
    FOREIGN KEY (traslado_id, producto_id) REFERENCES medstock.lineas_traslado (traslado_id, producto_id),
    FOREIGN KEY (producto_id, lote) REFERENCES medstock.lotes (producto_id, codigo)
);

CREATE TABLE medstock.recepciones_traslado (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    traslado_id uuid NOT NULL REFERENCES medstock.expediciones_traslado (traslado_id),
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    contenido jsonb NOT NULL,
    recibida_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (traslado_id, clave),
    UNIQUE (id, traslado_id)
);

CREATE TABLE medstock.lotes_recibidos_traslado (
    recepcion_id uuid NOT NULL,
    traslado_id uuid NOT NULL,
    producto_id text NOT NULL,
    lote text NOT NULL,
    aceptadas integer NOT NULL CHECK (aceptadas BETWEEN 0 AND 1000000),
    danadas integer NOT NULL CHECK (danadas BETWEEN 0 AND 1000000),
    observacion text,
    CHECK (aceptadas + danadas > 0),
    CHECK (danadas = 0 OR (observacion IS NOT NULL AND length(btrim(observacion)) BETWEEN 1 AND 240)),
    PRIMARY KEY (recepcion_id, producto_id, lote),
    FOREIGN KEY (recepcion_id, traslado_id) REFERENCES medstock.recepciones_traslado (id, traslado_id),
    FOREIGN KEY (traslado_id, producto_id, lote) REFERENCES medstock.lotes_expedidos (traslado_id, producto_id, lote)
);
CREATE INDEX lotes_recibidos_traslado_idx ON medstock.lotes_recibidos_traslado (traslado_id, producto_id, lote);

CREATE VIEW medstock.transito_traslados AS
SELECT e.traslado_id, e.producto_id, e.lote, e.unidades AS expedidas,
    coalesce(sum(r.aceptadas),0)::int AS aceptadas, coalesce(sum(r.danadas),0)::int AS danadas,
    (e.unidades - coalesce(sum(r.aceptadas + r.danadas),0))::int AS en_transito
FROM medstock.lotes_expedidos e
LEFT JOIN medstock.lotes_recibidos_traslado r
  ON r.traslado_id = e.traslado_id AND r.producto_id = e.producto_id AND r.lote = e.lote
GROUP BY e.traslado_id, e.producto_id, e.lote, e.unidades;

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
)
SELECT sede_id, ubicacion_id, producto_id, lote, condicion,
       sum(unidades)::bigint AS cantidad, min(recepcion) AS primera_recepcion
FROM movimientos
GROUP BY sede_id, ubicacion_id, producto_id, lote, condicion;

REVOKE ALL ON medstock.expediciones_traslado, medstock.lotes_expedidos,
    medstock.recepciones_traslado, medstock.lotes_recibidos_traslado, medstock.transito_traslados FROM PUBLIC;
