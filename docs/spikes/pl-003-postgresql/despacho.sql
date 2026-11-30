\set ON_ERROR_STOP on

BEGIN;
CREATE SCHEMA :"schema";
SET LOCAL search_path TO :"schema", pg_catalog;

CREATE TABLE ambitos_inventario (
    ubicacion text NOT NULL,
    producto text NOT NULL,
    PRIMARY KEY (ubicacion, producto)
);

CREATE TABLE lotes (
    id text PRIMARY KEY,
    ubicacion text NOT NULL,
    producto text NOT NULL,
    vence date NOT NULL,
    primera_recepcion timestamptz NOT NULL,
    bloqueado boolean NOT NULL DEFAULT false,
    saldo integer NOT NULL CHECK (saldo >= 0),
    FOREIGN KEY (ubicacion, producto) REFERENCES ambitos_inventario
);

CREATE TABLE solicitudes (
    id text PRIMARY KEY,
    ubicacion text NOT NULL,
    producto text NOT NULL,
    autorizadas integer NOT NULL CHECK (autorizadas > 0),
    entregadas integer NOT NULL DEFAULT 0 CHECK (entregadas BETWEEN 0 AND autorizadas),
    FOREIGN KEY (ubicacion, producto) REFERENCES ambitos_inventario
);

CREATE TABLE operaciones (
    clave text PRIMARY KEY,
    solicitud text NOT NULL REFERENCES solicitudes,
    unidades integer NOT NULL CHECK (unidades > 0),
    resultado jsonb
);

CREATE TABLE despachos (
    clave text PRIMARY KEY REFERENCES operaciones,
    solicitud text NOT NULL REFERENCES solicitudes,
    unidades integer NOT NULL CHECK (unidades > 0)
);

CREATE TABLE lineas_despacho (
    despacho text NOT NULL REFERENCES despachos,
    orden integer NOT NULL CHECK (orden > 0),
    lote text NOT NULL REFERENCES lotes,
    unidades integer NOT NULL CHECK (unidades > 0),
    PRIMARY KEY (despacho, orden),
    UNIQUE (despacho, lote)
);

CREATE TABLE auditoria (
    despacho text PRIMARY KEY REFERENCES despachos,
    evento text NOT NULL CHECK (evento = 'despacho_confirmado'),
    detalle jsonb NOT NULL
);

-- El llamador bloquea el ámbito completo antes de modificar sus lotes.
CREATE FUNCTION descontar_fefo(p_ubicacion text, p_producto text,
                               p_unidades integer, p_fecha_local date)
RETURNS TABLE (orden integer, lote text, unidades integer)
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
    lote_actual lotes%ROWTYPE;
    faltan integer := p_unidades;
BEGIN
    orden := 0;
    FOR lote_actual IN
        SELECT * FROM lotes
        WHERE ubicacion = p_ubicacion AND producto = p_producto
          AND vence > p_fecha_local AND NOT bloqueado AND saldo > 0
        ORDER BY vence, primera_recepcion, id
    LOOP
        orden := orden + 1;
        lote := lote_actual.id;
        unidades := LEAST(faltan, lote_actual.saldo);
        UPDATE lotes SET saldo = saldo - unidades WHERE id = lote;
        faltan := faltan - unidades;
        RETURN NEXT;
        EXIT WHEN faltan = 0;
    END LOOP;

    IF faltan <> 0 THEN
        RAISE EXCEPTION 'stock insuficiente para %', p_producto;
    END IF;
END;
$$;

CREATE FUNCTION despachar(p_clave text, p_solicitud text, p_unidades integer)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
    fecha_local CONSTANT date := DATE '2026-11-29';
    operacion operaciones%ROWTYPE;
    solicitud_actual solicitudes%ROWTYPE;
    disponible bigint;
    asignaciones jsonb;
    respuesta jsonb;
BEGIN
    IF p_clave IS NULL OR btrim(p_clave) = '' OR p_solicitud IS NULL
       OR p_unidades IS NULL OR p_unidades < 1 THEN
        RAISE EXCEPTION 'solicitud de despacho inválida' USING ERRCODE = '22023';
    END IF;

    -- La restricción única serializa las transacciones que comparten clave.
    INSERT INTO operaciones (clave, solicitud, unidades)
    VALUES (p_clave, p_solicitud, p_unidades)
    ON CONFLICT (clave) DO NOTHING;

    IF NOT FOUND THEN
        SELECT * INTO STRICT operacion FROM operaciones WHERE clave = p_clave;
        IF (operacion.solicitud, operacion.unidades) IS DISTINCT FROM
           (p_solicitud, p_unidades) THEN
            RAISE EXCEPTION 'clave reutilizada con contenido distinto' USING ERRCODE = '22023';
        END IF;
        RETURN operacion.resultado;
    END IF;

    -- NO KEY UPDATE evita competir con los locks de FK por las mismas claves.
    SELECT * INTO STRICT solicitud_actual
    FROM solicitudes WHERE id = p_solicitud FOR NO KEY UPDATE;

    IF p_unidades > solicitud_actual.autorizadas - solicitud_actual.entregadas THEN
        RAISE EXCEPTION 'la cantidad supera el saldo autorizado' USING ERRCODE = '22023';
    END IF;

    PERFORM 1 FROM ambitos_inventario
    WHERE ubicacion = solicitud_actual.ubicacion AND producto = solicitud_actual.producto
    FOR NO KEY UPDATE;

    -- Los dos despachos siguen el mismo orden de locks. El segundo calcula
    -- disponibilidad después de obtener el lock del ámbito en READ COMMITTED.
    SELECT COALESCE(SUM(saldo), 0) INTO disponible
    FROM lotes
    WHERE ubicacion = solicitud_actual.ubicacion AND producto = solicitud_actual.producto
      AND vence > fecha_local AND NOT bloqueado;

    IF disponible < p_unidades THEN
        -- Se conserva la respuesta idempotente del rechazo, sin movimiento de negocio.
        respuesta := jsonb_build_object('estado', 'stock_insuficiente',
                                        'disponible', disponible, 'entregadas', 0);
        UPDATE operaciones SET resultado = respuesta WHERE clave = p_clave;
        RETURN respuesta;
    END IF;

    INSERT INTO despachos VALUES (p_clave, p_solicitud, p_unidades);
    WITH asignadas AS (
        INSERT INTO lineas_despacho (despacho, orden, lote, unidades)
        SELECT p_clave, orden, lote, unidades
        FROM descontar_fefo(solicitud_actual.ubicacion, solicitud_actual.producto,
                            p_unidades, fecha_local)
        RETURNING orden, lote, unidades
    )
    SELECT jsonb_agg(jsonb_build_object('lote', lote, 'unidades', unidades) ORDER BY orden)
    INTO asignaciones FROM asignadas;

    UPDATE solicitudes SET entregadas = entregadas + p_unidades WHERE id = p_solicitud;
    respuesta := jsonb_build_object('estado', 'confirmado', 'entregadas', p_unidades,
                                    'lotes', asignaciones);
    INSERT INTO auditoria VALUES (p_clave, 'despacho_confirmado', respuesta);
    UPDATE operaciones SET resultado = respuesta WHERE clave = p_clave;
    RETURN respuesta;
END;
$$;

INSERT INTO ambitos_inventario VALUES ('farmacia-ensayo', 'producto-ficticio');

-- El lote de vencimiento próximo se recibió después, para distinguir FEFO de FIFO.
INSERT INTO lotes (id, ubicacion, producto, vence, primera_recepcion, saldo)
VALUES
    ('lote-posterior', 'farmacia-ensayo', 'producto-ficticio',
     '2027-03-01', '2026-11-10 12:00+00', 5),
    ('lote-proximo', 'farmacia-ensayo', 'producto-ficticio',
     '2027-01-01', '2026-11-20 12:00+00', 5);

INSERT INTO solicitudes (id, ubicacion, producto, autorizadas)
VALUES
    ('sol-a', 'farmacia-ensayo', 'producto-ficticio', 7),
    ('sol-b', 'farmacia-ensayo', 'producto-ficticio', 7),
    ('sol-fallo', 'farmacia-ensayo', 'producto-ficticio', 2);
COMMIT;
