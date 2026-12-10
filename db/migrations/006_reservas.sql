CREATE TABLE medstock.reservas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    solicitud_id uuid NOT NULL,
    sede_id text NOT NULL,
    ubicacion_id text NOT NULL,
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    contenido jsonb NOT NULL,
    version integer NOT NULL CHECK (version > 1),
    creada_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    vence_en timestamptz NOT NULL,
    CHECK (vence_en > creada_en),
    UNIQUE (sede_id, actor_id, clave),
    UNIQUE (id, solicitud_id),
    FOREIGN KEY (solicitud_id, sede_id) REFERENCES medstock.solicitudes (id, sede_id),
    FOREIGN KEY (sede_id, ubicacion_id) REFERENCES medstock.ubicaciones (sede_id, id)
);

CREATE TABLE medstock.reservas_lote (
    reserva_id uuid NOT NULL,
    solicitud_id uuid NOT NULL,
    linea_id integer NOT NULL,
    producto_id text NOT NULL,
    lote text NOT NULL,
    unidades integer NOT NULL CHECK (unidades > 0),
    PRIMARY KEY (reserva_id, linea_id, lote),
    FOREIGN KEY (reserva_id, solicitud_id) REFERENCES medstock.reservas (id, solicitud_id),
    FOREIGN KEY (solicitud_id, linea_id) REFERENCES medstock.lineas_solicitud (solicitud_id, id),
    FOREIGN KEY (producto_id, lote) REFERENCES medstock.lotes (producto_id, codigo)
);

CREATE TABLE medstock.consumos_reserva (
    despacho_id uuid NOT NULL,
    reserva_id uuid NOT NULL REFERENCES medstock.reservas (id),
    linea_id integer NOT NULL,
    lote text NOT NULL,
    PRIMARY KEY (despacho_id, linea_id, lote),
    FOREIGN KEY (despacho_id, linea_id, lote) REFERENCES medstock.salidas_lote (despacho_id, linea_id, lote),
    FOREIGN KEY (reserva_id, linea_id, lote) REFERENCES medstock.reservas_lote (reserva_id, linea_id, lote)
);

CREATE TABLE medstock.cierres_reserva (
    reserva_id uuid PRIMARY KEY REFERENCES medstock.reservas (id),
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    tipo text NOT NULL CHECK (tipo IN ('cancelada', 'invalidada')),
    motivo text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 1 AND 240),
    liberadas integer NOT NULL CHECK (liberadas > 0),
    version integer NOT NULL CHECK (version > 1),
    cerrada_en timestamptz NOT NULL DEFAULT statement_timestamp()
);

ALTER TABLE medstock.propuestas_despacho ADD COLUMN reserva_id uuid REFERENCES medstock.reservas (id);
CREATE INDEX reservas_solicitud_idx ON medstock.reservas (solicitud_id);
CREATE INDEX reservas_sede_ubicacion_idx ON medstock.reservas (sede_id, ubicacion_id, vence_en);
CREATE INDEX consumos_reserva_lote_idx ON medstock.consumos_reserva (reserva_id, linea_id, lote);

CREATE VIEW medstock.remanentes_reserva AS
SELECT l.reserva_id, l.solicitud_id, l.linea_id, l.producto_id, l.lote,
    l.unidades AS inicial, c.consumidas, l.unidades - c.consumidas AS remanente
FROM medstock.reservas_lote l
CROSS JOIN LATERAL (
    SELECT coalesce(sum(s.unidades), 0)::int AS consumidas
    FROM medstock.consumos_reserva x
    JOIN medstock.salidas_lote s ON s.despacho_id = x.despacho_id AND s.linea_id = x.linea_id AND s.lote = x.lote
    WHERE x.reserva_id = l.reserva_id AND x.linea_id = l.linea_id AND x.lote = l.lote
) c;

CREATE VIEW medstock.compromisos_vigentes AS
SELECT l.*, r.sede_id, r.ubicacion_id
FROM medstock.remanentes_reserva l
JOIN medstock.reservas r ON r.id = l.reserva_id
JOIN medstock.sedes s ON s.id = r.sede_id AND s.activa
JOIN medstock.ubicaciones u ON u.sede_id = r.sede_id AND u.id = r.ubicacion_id AND u.activa
JOIN medstock.productos p ON p.id = l.producto_id AND p.activo
JOIN medstock.lotes k ON k.producto_id = l.producto_id AND k.codigo = l.lote
WHERE l.remanente > 0 AND statement_timestamp() < r.vence_en
  AND k.vence > (statement_timestamp() AT TIME ZONE s.zona_horaria)::date
  AND NOT EXISTS (SELECT 1 FROM medstock.cierres_reserva c WHERE c.reserva_id = r.id);

REVOKE ALL ON medstock.reservas, medstock.reservas_lote, medstock.consumos_reserva,
    medstock.cierres_reserva, medstock.remanentes_reserva, medstock.compromisos_vigentes FROM PUBLIC;
