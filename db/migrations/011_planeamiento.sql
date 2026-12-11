ALTER TABLE medstock.lotes ALTER COLUMN vence DROP NOT NULL;
ALTER TABLE medstock.lotes ADD COLUMN vence_rotulo text;
ALTER TABLE medstock.lotes ADD CHECK (
    (vence IS NOT NULL AND vence_rotulo IS NULL)
    OR (vence IS NULL AND vence_rotulo IS NOT NULL AND vence_rotulo ~ '^(0[1-9]|1[0-2])/[0-9]{4}$'
        AND right(vence_rotulo,4)<>'0000')
);

CREATE TABLE medstock.politicas_planeamiento (
    sede_id text NOT NULL REFERENCES medstock.sedes (id),
    producto_id text NOT NULL REFERENCES medstock.productos (id),
    version integer NOT NULL CHECK (version>0),
    minimo integer CHECK (minimo>=0),
    alerta_mayor integer NOT NULL CHECK (alerta_mayor BETWEEN 1 AND 730),
    alerta_media integer NOT NULL CHECK (alerta_media BETWEEN 1 AND 730),
    alerta_menor integer NOT NULL CHECK (alerta_menor BETWEEN 1 AND 730),
    ventana integer NOT NULL CHECK (ventana BETWEEN 7 AND 365),
    cobertura_baja integer NOT NULL CHECK (cobertura_baja BETWEEN 1 AND 730),
    cobertura_alta integer NOT NULL CHECK (cobertura_alta BETWEEN 1 AND 730),
    regla_mes text NOT NULL CHECK (regla_mes IN ('pendiente','inicio','fin')),
    zona text NOT NULL,
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    evidencia text NOT NULL,
    clave uuid NOT NULL,
    vigente_desde timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (sede_id,producto_id,version),
    UNIQUE (sede_id,clave),
    CHECK (alerta_menor < alerta_media AND alerta_media < alerta_mayor AND cobertura_baja < cobertura_alta)
);

CREATE TABLE medstock.interpretaciones_lote (
    sede_id text NOT NULL,
    producto_id text NOT NULL,
    lote text NOT NULL,
    version integer NOT NULL,
    vence date NOT NULL,
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    evidencia text NOT NULL,
    confirmada_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (sede_id,producto_id,lote,version),
    FOREIGN KEY (sede_id,producto_id,version) REFERENCES medstock.politicas_planeamiento,
    FOREIGN KEY (producto_id,lote) REFERENCES medstock.lotes
);

CREATE FUNCTION medstock.vence_operativo(sede text, producto text, lote text, vence date)
RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
    SELECT coalesce($4,(
        SELECT CASE WHEN aplicada.regla_mes=actual.regla_mes THEN i.vence END
        FROM medstock.interpretaciones_lote i
        JOIN medstock.politicas_planeamiento aplicada USING (sede_id,producto_id,version)
        CROSS JOIN LATERAL (SELECT regla_mes FROM medstock.politicas_planeamiento p
          WHERE p.sede_id=i.sede_id AND p.producto_id=i.producto_id ORDER BY version DESC LIMIT 1) actual
        WHERE i.sede_id=$1 AND i.producto_id=$2 AND i.lote=$3 ORDER BY i.version DESC LIMIT 1
    ))
$$;

CREATE TABLE medstock.propuestas_redistribucion (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sede_destino text NOT NULL,
    ubicacion_destino text NOT NULL,
    sede_origen text NOT NULL,
    ubicacion_origen text NOT NULL,
    producto_id text NOT NULL,
    lote text NOT NULL,
    unidades integer NOT NULL CHECK (unidades BETWEEN 1 AND 1000000),
    capacidad integer NOT NULL CHECK (capacidad>=unidades),
    dias_transporte integer NOT NULL CHECK (dias_transporte BETWEEN 0 AND 365),
    conservacion text NOT NULL,
    fundamento text NOT NULL,
    datos_corte jsonb NOT NULL,
    proponente_id text NOT NULL REFERENCES medstock.trabajadores (id),
    clave uuid NOT NULL,
    registrada_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    FOREIGN KEY (sede_origen,ubicacion_origen) REFERENCES medstock.ubicaciones (sede_id,id),
    FOREIGN KEY (sede_destino,ubicacion_destino) REFERENCES medstock.ubicaciones (sede_id,id),
    FOREIGN KEY (producto_id,lote) REFERENCES medstock.lotes,
    UNIQUE (sede_destino,clave),
    CHECK (sede_origen<>sede_destino)
);

CREATE INDEX propuestas_redistribucion_destino ON medstock.propuestas_redistribucion (sede_destino,producto_id,registrada_en DESC);

CREATE TABLE medstock.decisiones_redistribucion (
    propuesta_id uuid PRIMARY KEY REFERENCES medstock.propuestas_redistribucion,
    actor_id text NOT NULL REFERENCES medstock.trabajadores (id),
    motivo text NOT NULL,
    traslado_id uuid UNIQUE REFERENCES medstock.traslados,
    decidida_en timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX despachos_planeamiento_fecha ON medstock.despachos (sede_id,confirmado_en);
CREATE INDEX solicitudes_planeamiento_fecha ON medstock.solicitudes (sede_id,creada_en);

CREATE VIEW medstock.movimientos_planeamiento AS
SELECT 'recepcion'::text AS tipo,r.id AS documento,r.sede_id,r.ubicacion_id,l.producto_id,l.lote,l.condicion,
       l.cantidad_base AS unidades,r.confirmada_en AS fecha,r.documento AS motivo
FROM medstock.recepciones r JOIN medstock.lineas_recepcion l ON l.recepcion_id=r.id
UNION ALL SELECT 'salida_final',d.id,d.sede_id,d.ubicacion_id,l.producto_id,l.lote,'utilizable',-l.unidades,d.confirmado_en,NULL
FROM medstock.despachos d JOIN medstock.salidas_lote l ON l.despacho_id=d.id
UNION ALL SELECT 'expedicion',t.id,t.sede_origen,t.ubicacion_origen,l.producto_id,l.lote,'utilizable',-l.unidades,e.expedida_en,NULL
FROM medstock.traslados t JOIN medstock.expediciones_traslado e ON e.traslado_id=t.id
JOIN medstock.lotes_expedidos l ON l.traslado_id=t.id
UNION ALL SELECT 'recepcion_traslado',r.id,t.sede_destino,t.ubicacion_destino,l.producto_id,l.lote,m.condicion,m.unidades,r.recibida_en,l.observacion
FROM medstock.traslados t JOIN medstock.recepciones_traslado r ON r.traslado_id=t.id
JOIN medstock.lotes_recibidos_traslado l ON l.recepcion_id=r.id
CROSS JOIN LATERAL (VALUES ('utilizable',l.aceptadas),('cuarentena',l.danadas)) m(condicion,unidades) WHERE m.unidades>0
UNION ALL SELECT 'ajuste_transito',f.id,f.sede_id,NULL,f.producto_id,f.lote,'transito',-f.unidades,a.aprobado_en,f.motivo
FROM medstock.faltantes_traslado f JOIN medstock.ajustes_transito a ON a.faltante_id=f.id
UNION ALL SELECT 'devolucion',r.id,d.sede_id,d.ubicacion_id,l.producto_id,r.lote,'cuarentena',r.unidades,r.registrada_en,r.causa
FROM medstock.devoluciones r JOIN medstock.despachos d ON d.id=r.despacho_id
JOIN medstock.salidas_lote l USING(despacho_id,linea_id,lote)
UNION ALL SELECT 'liberacion_devolucion',e.id,d.sede_id,d.ubicacion_id,l.producto_id,r.lote,m.condicion,m.unidades,e.evaluada_en,e.motivo
FROM medstock.evaluaciones_devolucion e JOIN medstock.devoluciones r ON r.id=e.devolucion_id
JOIN medstock.despachos d ON d.id=r.despacho_id JOIN medstock.salidas_lote l USING(despacho_id,linea_id,lote)
CROSS JOIN LATERAL (VALUES ('cuarentena',-e.unidades),('utilizable',e.unidades)) m(condicion,unidades) WHERE e.decision='liberar'
UNION ALL SELECT o.tipo,o.id,o.sede_id,o.ubicacion_id,o.producto_id,o.lote,o.condicion,o.diferencia,e.ejecutada_en,o.motivo
FROM medstock.operaciones_control o JOIN medstock.ejecuciones_control e ON e.operacion_id=o.id;

REVOKE ALL ON medstock.politicas_planeamiento,medstock.interpretaciones_lote,medstock.propuestas_redistribucion,
    medstock.decisiones_redistribucion,medstock.movimientos_planeamiento FROM PUBLIC;
REVOKE ALL ON FUNCTION medstock.vence_operativo(text,text,text,date) FROM PUBLIC;

CREATE OR REPLACE VIEW medstock.compromisos_vigentes AS
SELECT l.*, r.sede_id, r.ubicacion_id
FROM medstock.remanentes_reserva l
JOIN medstock.reservas r ON r.id = l.reserva_id
JOIN medstock.sedes s ON s.id = r.sede_id AND s.activa
JOIN medstock.ubicaciones u ON u.sede_id = r.sede_id AND u.id = r.ubicacion_id AND u.activa
JOIN medstock.productos p ON p.id = l.producto_id AND p.activo
JOIN medstock.lotes k ON k.producto_id = l.producto_id AND k.codigo = l.lote
WHERE l.remanente > 0 AND statement_timestamp() < r.vence_en
  AND medstock.vence_operativo(s.id,k.producto_id,k.codigo,k.vence) > (statement_timestamp() AT TIME ZONE s.zona_horaria)::date
  AND NOT EXISTS (SELECT 1 FROM medstock.lotes_bloqueados b
    WHERE b.sede_id=r.sede_id AND b.producto_id=l.producto_id AND b.lote=l.lote)
  AND NOT EXISTS (SELECT 1 FROM medstock.cierres_reserva c WHERE c.reserva_id = r.id);
