CREATE TABLE medstock.servicios (
    sede_id text NOT NULL REFERENCES medstock.sedes (id),
    id text NOT NULL,
    nombre text NOT NULL,
    activo boolean NOT NULL DEFAULT true,
    PRIMARY KEY (sede_id, id)
);

CREATE TABLE medstock.asignaciones_servicio (
    sede_id text NOT NULL,
    servicio_id text NOT NULL,
    trabajador_id text NOT NULL REFERENCES medstock.trabajadores (id),
    activa boolean NOT NULL DEFAULT true,
    PRIMARY KEY (sede_id, servicio_id, trabajador_id),
    FOREIGN KEY (sede_id, servicio_id) REFERENCES medstock.servicios (sede_id, id)
);

CREATE TABLE medstock.solicitudes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sede_id text NOT NULL,
    servicio_id text NOT NULL,
    solicitante_id text NOT NULL REFERENCES medstock.trabajadores (id),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    creada_en timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (sede_id, servicio_id) REFERENCES medstock.servicios (sede_id, id),
    UNIQUE (id, sede_id)
);

CREATE TABLE medstock.lineas_solicitud (
    solicitud_id uuid NOT NULL REFERENCES medstock.solicitudes (id),
    id integer NOT NULL CHECK (id > 0),
    producto_id text NOT NULL REFERENCES medstock.productos (id),
    solicitadas integer NOT NULL CHECK (solicitadas BETWEEN 1 AND 1000000),
    PRIMARY KEY (solicitud_id, id),
    UNIQUE (solicitud_id, producto_id)
);

CREATE TABLE medstock.autorizaciones (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    solicitud_id uuid NOT NULL,
    sede_id text NOT NULL,
    ubicacion_origen_id text NOT NULL,
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    version integer NOT NULL CHECK (version > 1),
    creada_en timestamptz NOT NULL DEFAULT now(),
    UNIQUE (solicitud_id, version),
    UNIQUE (id, solicitud_id),
    FOREIGN KEY (solicitud_id, sede_id) REFERENCES medstock.solicitudes (id, sede_id),
    FOREIGN KEY (sede_id, ubicacion_origen_id) REFERENCES medstock.ubicaciones (sede_id, id)
);

CREATE TABLE medstock.lineas_autorizacion (
    autorizacion_id uuid NOT NULL,
    solicitud_id uuid NOT NULL,
    linea_id integer NOT NULL,
    autorizadas integer NOT NULL CHECK (autorizadas BETWEEN 0 AND 1000000),
    rechazadas integer NOT NULL CHECK (rechazadas BETWEEN 0 AND 1000000),
    motivo_rechazo text,
    CHECK (autorizadas + rechazadas > 0),
    CHECK ((rechazadas = 0 AND motivo_rechazo IS NULL) OR
           (rechazadas > 0 AND motivo_rechazo IS NOT NULL AND length(btrim(motivo_rechazo)) BETWEEN 1 AND 240)),
    PRIMARY KEY (autorizacion_id, linea_id),
    FOREIGN KEY (autorizacion_id, solicitud_id) REFERENCES medstock.autorizaciones (id, solicitud_id),
    FOREIGN KEY (solicitud_id, linea_id) REFERENCES medstock.lineas_solicitud (solicitud_id, id)
);

CREATE INDEX lineas_autorizacion_solicitud_linea_idx ON medstock.lineas_autorizacion (solicitud_id, linea_id);
REVOKE ALL ON medstock.servicios, medstock.asignaciones_servicio, medstock.solicitudes,
    medstock.lineas_solicitud, medstock.autorizaciones, medstock.lineas_autorizacion FROM PUBLIC;
