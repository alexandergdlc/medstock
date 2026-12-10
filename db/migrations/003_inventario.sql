CREATE TABLE medstock.productos (
    id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{1,64}$'),
    tipo text NOT NULL CHECK (tipo IN ('medicamento', 'insumo')),
    descripcion text NOT NULL CHECK (btrim(descripcion) <> ''),
    unidad_base text NOT NULL CHECK (btrim(unidad_base) <> ''),
    fabricante text NOT NULL CHECK (btrim(fabricante) <> ''),
    activo boolean NOT NULL DEFAULT true
);

CREATE TABLE medstock.presentaciones (
    producto_id text NOT NULL REFERENCES medstock.productos (id),
    id text NOT NULL CHECK (id ~ '^[a-z0-9-]{1,64}$'),
    factor integer NOT NULL CHECK (factor BETWEEN 1 AND 1000000),
    PRIMARY KEY (producto_id, id)
);

CREATE TABLE medstock.lotes (
    producto_id text NOT NULL REFERENCES medstock.productos (id),
    codigo text NOT NULL CHECK (btrim(codigo) <> ''),
    vence date NOT NULL,
    PRIMARY KEY (producto_id, codigo)
);

CREATE TABLE medstock.recepciones (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sede_id text NOT NULL,
    ubicacion_id text NOT NULL,
    trabajador_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    contenido jsonb NOT NULL,
    procedencia text NOT NULL CHECK (btrim(procedencia) <> ''),
    documento text NOT NULL CHECK (btrim(documento) <> ''),
    confirmada_en timestamptz NOT NULL DEFAULT now(),
    UNIQUE (sede_id, trabajador_id, clave),
    FOREIGN KEY (sede_id, ubicacion_id) REFERENCES medstock.ubicaciones (sede_id, id)
);

CREATE INDEX recepciones_sede_ubicacion_idx ON medstock.recepciones (sede_id, ubicacion_id);

CREATE TABLE medstock.lineas_recepcion (
    recepcion_id uuid NOT NULL REFERENCES medstock.recepciones (id),
    numero integer NOT NULL CHECK (numero > 0),
    producto_id text NOT NULL,
    lote text NOT NULL,
    presentacion_id text NOT NULL,
    cantidad_presentaciones integer NOT NULL CHECK (cantidad_presentaciones BETWEEN 1 AND 1000000),
    factor_aplicado integer NOT NULL CHECK (factor_aplicado BETWEEN 1 AND 1000000),
    cantidad_base bigint GENERATED ALWAYS AS (cantidad_presentaciones::bigint * factor_aplicado) STORED,
    condicion text NOT NULL CHECK (condicion IN ('utilizable', 'cuarentena')),
    PRIMARY KEY (recepcion_id, numero),
    FOREIGN KEY (producto_id, lote) REFERENCES medstock.lotes (producto_id, codigo),
    FOREIGN KEY (producto_id, presentacion_id) REFERENCES medstock.presentaciones (producto_id, id)
);

REVOKE ALL ON medstock.productos, medstock.presentaciones, medstock.lotes,
    medstock.recepciones, medstock.lineas_recepcion FROM PUBLIC;
