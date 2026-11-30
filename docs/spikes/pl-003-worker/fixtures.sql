BEGIN;

CREATE TABLE identidades_http (
    huella text PRIMARY KEY,
    actor text UNIQUE NOT NULL
);

CREATE TABLE identidades_jwt (
    emisor text NOT NULL,
    sujeto uuid NOT NULL,
    actor text NOT NULL REFERENCES identidades_http (actor),
    PRIMARY KEY (emisor, sujeto)
);

CREATE TABLE permisos_http (
    actor text NOT NULL REFERENCES identidades_http (actor),
    sede text NOT NULL,
    vigente boolean NOT NULL DEFAULT true,
    PRIMARY KEY (actor, sede)
);

CREATE FUNCTION permiso_http_vigente(p_actor text, p_sede text)
RETURNS boolean
LANGUAGE sql SET search_path FROM CURRENT AS $$
    SELECT vigente FROM permisos_http
    WHERE actor = p_actor AND sede = p_sede FOR SHARE;
$$;

CREATE TABLE solicitudes_http (
    solicitud text PRIMARY KEY REFERENCES solicitudes_multilinea,
    sede text NOT NULL,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    propuesta text UNIQUE NOT NULL
);

CREATE TABLE operaciones_http (
    sede text NOT NULL,
    actor text NOT NULL,
    clave text NOT NULL,
    entrada text NOT NULL,
    estado_http integer CHECK (estado_http IN (201, 409)),
    resultado jsonb,
    PRIMARY KEY (sede, actor, clave),
    FOREIGN KEY (actor, sede) REFERENCES permisos_http,
    CHECK ((estado_http IS NULL) = (resultado IS NULL))
);

INSERT INTO solicitudes_http (solicitud, sede, propuesta) VALUES
    ('sol-10', 'sede-01', 'prop-a'),
    ('sol-10-b', 'sede-01', 'prop-b');

-- Los controles de fallos viven únicamente en la base efímera del ensayo.
CREATE TABLE control_ensayo (
    id integer PRIMARY KEY,
    solicitud_retenida text,
    solicitud_con_fallo text
);
INSERT INTO control_ensayo VALUES (1, NULL, NULL);

CREATE FUNCTION ensayo_retener_auditoria() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    PERFORM 1
    FROM control_ensayo
    JOIN despachos_multilinea AS d ON d.clave = NEW.despacho
    WHERE id = 1 AND d.solicitud = solicitud_retenida
    FOR UPDATE OF control_ensayo;
    RETURN NEW;
END;
$$;

CREATE FUNCTION ensayo_fallar_al_confirmar() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM control_ensayo
        JOIN despachos_multilinea AS d ON d.clave = NEW.despacho
        WHERE id = 1 AND d.solicitud = solicitud_con_fallo
    ) THEN
        RAISE EXCEPTION 'fallo de ensayo previo a confirmar' USING ERRCODE = 'P0030';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER ensayo_retener AFTER INSERT ON auditoria_multilinea
FOR EACH ROW EXECUTE FUNCTION ensayo_retener_auditoria();

CREATE CONSTRAINT TRIGGER ensayo_fallar AFTER INSERT ON auditoria_multilinea
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ensayo_fallar_al_confirmar();

COMMIT;
