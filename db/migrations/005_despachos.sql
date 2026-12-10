CREATE TABLE medstock.propuestas_despacho (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    solicitud_id uuid NOT NULL,
    sede_id text NOT NULL,
    ubicacion_id text NOT NULL,
    version integer NOT NULL CHECK (version > 0),
    lineas jsonb NOT NULL,
    creada_en timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (solicitud_id, sede_id) REFERENCES medstock.solicitudes (id, sede_id),
    FOREIGN KEY (sede_id, ubicacion_id) REFERENCES medstock.ubicaciones (sede_id, id)
);

CREATE TABLE medstock.consentimientos_parciales (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    propuesta_id uuid NOT NULL REFERENCES medstock.propuestas_despacho (id),
    aceptante_id text NOT NULL REFERENCES medstock.trabajadores (id),
    registrador_id text NOT NULL REFERENCES medstock.trabajadores (id),
    referencia text NOT NULL CHECK (length(btrim(referencia)) BETWEEN 1 AND 240),
    lineas jsonb NOT NULL,
    registrado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE medstock.despachos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    propuesta_id uuid NOT NULL UNIQUE REFERENCES medstock.propuestas_despacho (id),
    solicitud_id uuid NOT NULL,
    sede_id text NOT NULL,
    ubicacion_id text NOT NULL,
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    contenido jsonb NOT NULL,
    constancia jsonb NOT NULL,
    confirmado_en timestamptz NOT NULL DEFAULT now(),
    UNIQUE (sede_id, actor_id, clave),
    UNIQUE (id, solicitud_id),
    FOREIGN KEY (solicitud_id, sede_id) REFERENCES medstock.solicitudes (id, sede_id),
    FOREIGN KEY (sede_id, ubicacion_id) REFERENCES medstock.ubicaciones (sede_id, id)
);

CREATE TABLE medstock.salidas_lote (
    despacho_id uuid NOT NULL,
    solicitud_id uuid NOT NULL,
    linea_id integer NOT NULL,
    producto_id text NOT NULL,
    lote text NOT NULL,
    unidades integer NOT NULL CHECK (unidades > 0),
    PRIMARY KEY (despacho_id, linea_id, lote),
    FOREIGN KEY (despacho_id, solicitud_id) REFERENCES medstock.despachos (id, solicitud_id),
    FOREIGN KEY (solicitud_id, linea_id) REFERENCES medstock.lineas_solicitud (solicitud_id, id),
    FOREIGN KEY (producto_id, lote) REFERENCES medstock.lotes (producto_id, codigo)
);

CREATE INDEX salidas_lote_solicitud_idx ON medstock.salidas_lote (solicitud_id, linea_id);
CREATE INDEX despachos_ubicacion_idx ON medstock.despachos (sede_id, ubicacion_id);

CREATE VIEW medstock.saldo_lotes AS
WITH movimientos AS (
    SELECT r.sede_id, r.ubicacion_id, l.producto_id, l.lote, l.condicion,
           l.cantidad_base AS unidades, r.confirmada_en AS recepcion
    FROM medstock.recepciones r JOIN medstock.lineas_recepcion l ON l.recepcion_id = r.id
    UNION ALL
    SELECT d.sede_id, d.ubicacion_id, l.producto_id, l.lote, 'utilizable',
           -l.unidades::bigint, NULL
    FROM medstock.despachos d JOIN medstock.salidas_lote l ON l.despacho_id = d.id
)
SELECT sede_id, ubicacion_id, producto_id, lote, condicion,
       sum(unidades)::bigint AS cantidad, min(recepcion) AS primera_recepcion
FROM movimientos
GROUP BY sede_id, ubicacion_id, producto_id, lote, condicion;

REVOKE ALL ON medstock.propuestas_despacho, medstock.consentimientos_parciales,
    medstock.despachos, medstock.salidas_lote, medstock.saldo_lotes FROM PUBLIC;
