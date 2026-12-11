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
