CREATE TABLE medstock.controles_lote (
    orden bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    sede_id text NOT NULL REFERENCES medstock.sedes (id),
    producto_id text NOT NULL,
    lote text NOT NULL,
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    accion text NOT NULL CHECK (accion IN ('bloquear','liberar','retirar')),
    motivo text NOT NULL,
    evidencia text NOT NULL,
    registrada_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (sede_id, clave),
    FOREIGN KEY (producto_id, lote) REFERENCES medstock.lotes (producto_id, codigo)
);

CREATE INDEX controles_lote_ambito_idx ON medstock.controles_lote (sede_id, producto_id, lote, orden DESC);

CREATE VIEW medstock.lotes_bloqueados AS
SELECT sede_id, producto_id, lote, accion
FROM (
    SELECT DISTINCT ON (sede_id, producto_id, lote) sede_id, producto_id, lote, accion
    FROM medstock.controles_lote ORDER BY sede_id, producto_id, lote, orden DESC
) actual WHERE accion <> 'liberar';

CREATE TABLE medstock.operaciones_control (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sede_id text NOT NULL,
    ubicacion_id text NOT NULL,
    producto_id text NOT NULL,
    lote text NOT NULL,
    condicion text NOT NULL CHECK (condicion IN ('utilizable','cuarentena')),
    tipo text NOT NULL CHECK (tipo IN ('conteo','ajuste','baja')),
    diferencia integer NOT NULL CHECK (diferencia BETWEEN -1000000 AND 1000000),
    contado integer CHECK (contado BETWEEN 0 AND 1000000),
    saldo_corte bigint NOT NULL,
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    motivo text NOT NULL,
    evidencia text NOT NULL,
    creada_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (sede_id, clave),
    UNIQUE (id, actor_id),
    FOREIGN KEY (sede_id, ubicacion_id) REFERENCES medstock.ubicaciones (sede_id, id),
    FOREIGN KEY (producto_id, lote) REFERENCES medstock.lotes (producto_id, codigo),
    CHECK ((tipo='conteo') = (contado IS NOT NULL)),
    CHECK (tipo <> 'conteo' OR diferencia = contado - saldo_corte),
    CHECK (tipo <> 'baja' OR (condicion='cuarentena' AND diferencia<0)),
    CHECK (tipo <> 'ajuste' OR diferencia<>0)
);

CREATE TABLE medstock.decisiones_control (
    operacion_id uuid PRIMARY KEY,
    proponente_id text NOT NULL,
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    emisor text NOT NULL,
    sujeto uuid NOT NULL,
    decision text NOT NULL CHECK (decision IN ('aprobar','rechazar')),
    motivo text NOT NULL,
    decidida_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    CHECK (actor_id <> proponente_id),
    FOREIGN KEY (operacion_id, proponente_id) REFERENCES medstock.operaciones_control (id, actor_id)
);

CREATE TABLE medstock.ejecuciones_control (
    operacion_id uuid PRIMARY KEY REFERENCES medstock.decisiones_control (operacion_id),
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    ejecutada_en timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE medstock.eventos_control (
    sede_id text NOT NULL REFERENCES medstock.sedes (id),
    secuencia bigint NOT NULL CHECK (secuencia > 0),
    tipo text NOT NULL,
    fecha timestamptz NOT NULL,
    datos jsonb NOT NULL,
    anterior text NOT NULL,
    huella text NOT NULL,
    PRIMARY KEY (sede_id, secuencia)
);

CREATE FUNCTION medstock.huella_control(text,bigint,text,timestamptz,jsonb,text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
    SELECT encode(sha256(convert_to(jsonb_build_array($1,$2,$3,$4 AT TIME ZONE 'UTC',$5,$6)::text,'UTF8')),'hex')
$$;

CREATE FUNCTION medstock.anexar_evento_control() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    cuerpo jsonb;
    sede text;
    sec bigint;
    previa text;
    fecha_evento timestamptz := statement_timestamp();
BEGIN
    cuerpo := to_jsonb(NEW);
    IF TG_OP = 'DELETE' THEN
        cuerpo := to_jsonb(OLD);
    END IF;
    sede := cuerpo->>'sede_id';
    IF sede IS NULL THEN
        SELECT sede_id INTO STRICT sede FROM medstock.operaciones_control WHERE id=(cuerpo->>'operacion_id')::uuid;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        cuerpo := cuerpo || jsonb_build_object('antes',to_jsonb(OLD));
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('auditoria-control/' || sede, 0));
    SELECT e.secuencia,e.huella INTO sec,previa FROM medstock.eventos_control e
    WHERE e.sede_id=sede ORDER BY e.secuencia DESC LIMIT 1;
    sec := coalesce(sec,0)+1;
    previa := coalesce(previa,repeat('0',64));
    INSERT INTO medstock.eventos_control VALUES
        (sede,sec,TG_TABLE_NAME || '/' || TG_OP,fecha_evento,cuerpo,previa,
         medstock.huella_control(sede,sec,TG_TABLE_NAME || '/' || TG_OP,fecha_evento,cuerpo,previa));
    RETURN NULL;
END
$$;

CREATE TRIGGER tr_control_lote AFTER INSERT ON medstock.controles_lote
FOR EACH ROW EXECUTE FUNCTION medstock.anexar_evento_control();
CREATE TRIGGER tr_operacion_control AFTER INSERT ON medstock.operaciones_control
FOR EACH ROW EXECUTE FUNCTION medstock.anexar_evento_control();
CREATE TRIGGER tr_decision_control AFTER INSERT ON medstock.decisiones_control
FOR EACH ROW EXECUTE FUNCTION medstock.anexar_evento_control();
CREATE TRIGGER tr_ejecucion_control AFTER INSERT ON medstock.ejecuciones_control
FOR EACH ROW EXECUTE FUNCTION medstock.anexar_evento_control();
CREATE TRIGGER tr_permiso_control AFTER INSERT OR UPDATE OR DELETE ON medstock.asignaciones_sede
FOR EACH ROW EXECUTE FUNCTION medstock.anexar_evento_control();

REVOKE ALL ON medstock.controles_lote, medstock.lotes_bloqueados, medstock.operaciones_control,
    medstock.decisiones_control, medstock.ejecuciones_control, medstock.eventos_control FROM PUBLIC;
REVOKE ALL ON FUNCTION medstock.anexar_evento_control(), medstock.huella_control(text,bigint,text,timestamptz,jsonb,text) FROM PUBLIC;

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
    UNION ALL
    SELECT o.sede_id,o.ubicacion_id,o.producto_id,o.lote,o.condicion,o.diferencia::bigint,
        CASE WHEN o.diferencia>0 THEN e.ejecutada_en END
    FROM medstock.ejecuciones_control e JOIN medstock.operaciones_control o ON o.id=e.operacion_id
)
SELECT sede_id, ubicacion_id, producto_id, lote, condicion,
       sum(unidades)::bigint AS cantidad, min(recepcion) AS primera_recepcion
FROM movimientos
GROUP BY sede_id, ubicacion_id, producto_id, lote, condicion;

CREATE OR REPLACE VIEW medstock.compromisos_vigentes AS
SELECT l.*, r.sede_id, r.ubicacion_id
FROM medstock.remanentes_reserva l
JOIN medstock.reservas r ON r.id = l.reserva_id
JOIN medstock.sedes s ON s.id = r.sede_id AND s.activa
JOIN medstock.ubicaciones u ON u.sede_id = r.sede_id AND u.id = r.ubicacion_id AND u.activa
JOIN medstock.productos p ON p.id = l.producto_id AND p.activo
JOIN medstock.lotes k ON k.producto_id = l.producto_id AND k.codigo = l.lote
WHERE l.remanente > 0 AND statement_timestamp() < r.vence_en
  AND k.vence > (statement_timestamp() AT TIME ZONE s.zona_horaria)::date
  AND NOT EXISTS (SELECT 1 FROM medstock.lotes_bloqueados b
    WHERE b.sede_id=r.sede_id AND b.producto_id=l.producto_id AND b.lote=l.lote)
  AND NOT EXISTS (SELECT 1 FROM medstock.cierres_reserva c WHERE c.reserva_id = r.id);
