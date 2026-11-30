BEGIN;

CREATE TABLE solicitudes_multilinea (
    id text PRIMARY KEY,
    ubicacion text NOT NULL
);

CREATE TABLE lineas_solicitud_multilinea (
    solicitud text NOT NULL REFERENCES solicitudes_multilinea,
    numero integer NOT NULL CHECK (numero > 0),
    producto text NOT NULL,
    autorizadas integer NOT NULL CHECK (autorizadas > 0),
    entregadas integer NOT NULL DEFAULT 0 CHECK (entregadas BETWEEN 0 AND autorizadas),
    PRIMARY KEY (solicitud, numero)
);

CREATE TABLE despachos_multilinea (
    clave text PRIMARY KEY,
    solicitud text NOT NULL REFERENCES solicitudes_multilinea,
    unidades_por_linea integer[] NOT NULL,
    UNIQUE (clave, solicitud)
);

CREATE TABLE asignaciones_multilinea (
    despacho text NOT NULL,
    solicitud text NOT NULL,
    linea integer NOT NULL,
    orden integer NOT NULL CHECK (orden > 0),
    lote text NOT NULL REFERENCES lotes,
    unidades integer NOT NULL CHECK (unidades > 0),
    PRIMARY KEY (despacho, linea, orden),
    FOREIGN KEY (despacho, solicitud) REFERENCES despachos_multilinea (clave, solicitud),
    FOREIGN KEY (solicitud, linea) REFERENCES lineas_solicitud_multilinea (solicitud, numero)
);

CREATE TABLE auditoria_multilinea (
    despacho text PRIMARY KEY REFERENCES despachos_multilinea,
    evento text NOT NULL CHECK (evento = 'despacho_confirmado')
);

CREATE FUNCTION despachar_multilinea(p_clave text, p_solicitud text, p_unidades integer[])
RETURNS text
LANGUAGE plpgsql
SET search_path FROM CURRENT
AS $$
DECLARE
    fecha_local CONSTANT date := DATE '2026-11-29';
    documento despachos_multilinea%ROWTYPE;
    ubicacion_salida text;
    linea_actual lineas_solicitud_multilinea%ROWTYPE;
    cantidad integer;
BEGIN
    IF p_clave IS NULL OR btrim(p_clave) = '' OR p_solicitud IS NULL
       OR array_ndims(p_unidades) IS DISTINCT FROM 1
       OR array_lower(p_unidades, 1) IS DISTINCT FROM 1
       OR EXISTS (SELECT 1 FROM unnest(p_unidades) AS u WHERE u IS NULL OR u < 1) THEN
        RAISE EXCEPTION 'solicitud de despacho inválida' USING ERRCODE = '22023';
    END IF;

    INSERT INTO despachos_multilinea (clave, solicitud, unidades_por_linea)
    VALUES (p_clave, p_solicitud, p_unidades)
    ON CONFLICT (clave) DO NOTHING;
    IF NOT FOUND THEN
        SELECT * INTO STRICT documento FROM despachos_multilinea WHERE clave = p_clave;
        IF (documento.solicitud, documento.unidades_por_linea) IS DISTINCT FROM
           (p_solicitud, p_unidades) THEN
            RAISE EXCEPTION 'clave reutilizada con contenido distinto' USING ERRCODE = '22023';
        END IF;
        RETURN documento.clave;
    END IF;

    SELECT ubicacion INTO STRICT ubicacion_salida
    FROM solicitudes_multilinea WHERE id = p_solicitud FOR NO KEY UPDATE;

    IF cardinality(p_unidades) <> (
        SELECT count(*) FROM lineas_solicitud_multilinea WHERE solicitud = p_solicitud
    ) THEN
        RAISE EXCEPTION 'la cantidad de líneas es incorrecta' USING ERRCODE = '22023';
    END IF;

    -- Un orden global de adquisición sirve también cuando coinciden varios productos.
    PERFORM 1
    FROM ambitos_inventario AS a
    WHERE a.ubicacion = ubicacion_salida
      AND a.producto IN (SELECT producto FROM lineas_solicitud_multilinea
                         WHERE solicitud = p_solicitud)
    ORDER BY a.ubicacion, a.producto
    FOR NO KEY UPDATE;

    FOR linea_actual IN
        SELECT * FROM lineas_solicitud_multilinea AS l
        WHERE l.solicitud = p_solicitud ORDER BY l.numero
    LOOP
        cantidad := p_unidades[linea_actual.numero];
        IF cantidad IS NULL OR cantidad > linea_actual.autorizadas - linea_actual.entregadas THEN
            RAISE EXCEPTION 'la línea % supera el saldo autorizado o falta en el despacho',
                linea_actual.numero USING ERRCODE = '22023';
        END IF;

        INSERT INTO asignaciones_multilinea (despacho, solicitud, linea, orden, lote, unidades)
        SELECT p_clave, p_solicitud, linea_actual.numero, orden, lote, unidades
        FROM descontar_fefo(ubicacion_salida, linea_actual.producto, cantidad, fecha_local);

        UPDATE lineas_solicitud_multilinea
        SET entregadas = entregadas + cantidad
        WHERE solicitud = p_solicitud AND numero = linea_actual.numero;
    END LOOP;

    INSERT INTO auditoria_multilinea VALUES (p_clave, 'despacho_confirmado');
    RETURN p_clave;
END;
$$;

INSERT INTO ambitos_inventario
SELECT 'farmacia-ensayo', 'producto-' || lpad(n::text, 2, '0')
FROM generate_series(1, 10) AS n;

INSERT INTO lotes (id, ubicacion, producto, vence, primera_recepcion, saldo)
SELECT a.producto || '-' || semilla.serie, a.ubicacion, a.producto,
       semilla.vence, semilla.recibido, semilla.saldo
FROM ambitos_inventario AS a
CROSS JOIN (
    VALUES ('proximo', DATE '2027-01-01', TIMESTAMPTZ '2026-11-20 12:00+00', 2),
           ('posterior', DATE '2027-03-01', TIMESTAMPTZ '2026-11-10 12:00+00', 4)
) AS semilla(serie, vence, recibido, saldo)
WHERE a.producto LIKE 'producto-%' AND a.producto <> 'producto-ficticio';

INSERT INTO solicitudes_multilinea VALUES
    ('sol-10', 'farmacia-ensayo'),
    ('sol-10-b', 'farmacia-ensayo');
INSERT INTO lineas_solicitud_multilinea (solicitud, numero, producto, autorizadas)
SELECT 'sol-10', n, 'producto-' || lpad(n::text, 2, '0'), 3
FROM generate_series(1, 10) AS n;

-- El orden de entrada de B es inverso. Sus primeras nueve líneas solicitan 3
-- unidades; la décima solicita 4 del producto-01.
INSERT INTO lineas_solicitud_multilinea (solicitud, numero, producto, autorizadas)
SELECT 'sol-10-b', n, 'producto-' || lpad((11 - n)::text, 2, '0'),
       CASE WHEN n = 10 THEN 4 ELSE 3 END
FROM generate_series(1, 10) AS n;

COMMIT;
