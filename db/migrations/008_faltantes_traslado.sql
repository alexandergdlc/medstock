CREATE TABLE medstock.faltantes_traslado (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    traslado_id uuid NOT NULL,
    producto_id text NOT NULL,
    lote text NOT NULL,
    sede_id text NOT NULL REFERENCES medstock.sedes (id),
    solicitante_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    unidades integer NOT NULL CHECK (unidades BETWEEN 1 AND 1000000),
    motivo text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 1 AND 240),
    evidencia text NOT NULL CHECK (length(btrim(evidencia)) BETWEEN 1 AND 240),
    solicitada_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (traslado_id, clave),
    UNIQUE (id, solicitante_id),
    FOREIGN KEY (traslado_id, producto_id, lote)
        REFERENCES medstock.lotes_expedidos (traslado_id, producto_id, lote)
);

CREATE TABLE medstock.ajustes_transito (
    faltante_id uuid PRIMARY KEY,
    solicitante_id text NOT NULL,
    aprobador_id text NOT NULL REFERENCES medstock.trabajadores (id),
    aprobado_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    CHECK (solicitante_id <> aprobador_id),
    FOREIGN KEY (faltante_id, solicitante_id)
        REFERENCES medstock.faltantes_traslado (id, solicitante_id)
);

CREATE INDEX faltantes_traslado_lote_idx ON medstock.faltantes_traslado (traslado_id, producto_id, lote);

CREATE OR REPLACE VIEW medstock.transito_traslados AS
WITH ajustes AS (
    SELECT f.traslado_id, f.producto_id, f.lote, sum(f.unidades)::int AS unidades
    FROM medstock.faltantes_traslado f
    JOIN medstock.ajustes_transito a ON a.faltante_id = f.id
    GROUP BY f.traslado_id, f.producto_id, f.lote
)
SELECT e.traslado_id, e.producto_id, e.lote, e.unidades AS expedidas,
    coalesce(sum(r.aceptadas),0)::int AS aceptadas, coalesce(sum(r.danadas),0)::int AS danadas,
    (e.unidades - coalesce(sum(r.aceptadas + r.danadas),0) - coalesce(a.unidades,0))::int AS en_transito,
    coalesce(a.unidades,0) AS ajustadas
FROM medstock.lotes_expedidos e
LEFT JOIN medstock.lotes_recibidos_traslado r USING (traslado_id, producto_id, lote)
LEFT JOIN ajustes a ON a.traslado_id = e.traslado_id AND a.producto_id = e.producto_id AND a.lote = e.lote
GROUP BY e.traslado_id, e.producto_id, e.lote, e.unidades, a.unidades;

REVOKE ALL ON medstock.faltantes_traslado, medstock.ajustes_transito FROM PUBLIC;
