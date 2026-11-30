\set ON_ERROR_STOP on
\set schema pl003_ensayo

-- Aplicar una sola vez, como dueño del esquema de una base de ensayo.
SELECT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = :'worker_role' AND rolcanlogin
          AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb
          AND NOT rolreplication AND rolname <> current_user
) AND :'issuer' ~ '^https://[a-z0-9-]+\.supabase\.co/auth/v1$'
  AND :'sujeto_a'::uuid <> :'sujeto_b'::uuid
  AND :'sujeto_a'::uuid <> :'sujeto_otra'::uuid
  AND :'sujeto_b'::uuid <> :'sujeto_otra'::uuid AS configuracion_valida
\gset
\if :configuracion_valida
\else
    \echo Verifica el rol de ejecución, el emisor y los tres usuarios distintos de ensayo.
    SELECT 1 / 0;
\endif

\ir ../pl-003-postgresql/despacho.sql
SET search_path TO :"schema", pg_catalog, pg_temp;
\ir ../pl-003-postgresql/despacho_multilinea.sql
\ir fixtures.sql

BEGIN;
INSERT INTO identidades_http (huella, actor) VALUES
    ('solo-jwt-a', 'farmacia-a'), ('solo-jwt-b', 'farmacia-b'),
    ('solo-jwt-otra', 'farmacia-otra');
INSERT INTO identidades_jwt (emisor, sujeto, actor) VALUES
    (:'issuer', :'sujeto_a'::uuid, 'farmacia-a'),
    (:'issuer', :'sujeto_b'::uuid, 'farmacia-b'),
    (:'issuer', :'sujeto_otra'::uuid, 'farmacia-otra');
INSERT INTO permisos_http (actor, sede) VALUES
    ('farmacia-a', 'sede-01'), ('farmacia-b', 'sede-01'), ('farmacia-otra', 'sede-02');

-- El rol del Worker ejecuta el despacho, pero no edita directamente el stock
-- ni los permisos. Las funciones usan el search_path fijado al crearlas.
ALTER FUNCTION descontar_fefo(text, text, integer, date) SET search_path FROM CURRENT;
ALTER FUNCTION despachar_multilinea(text, text, integer[]) SECURITY DEFINER;
ALTER FUNCTION permiso_http_vigente(text, text) SECURITY DEFINER;
-- El trigger diferido se ejecuta fuera de la función de despacho al confirmar.
ALTER FUNCTION ensayo_fallar_al_confirmar() SECURITY DEFINER;
REVOKE ALL ON SCHEMA :"schema" FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA :"schema" FROM PUBLIC;
GRANT USAGE ON SCHEMA :"schema" TO :"worker_role";
GRANT EXECUTE ON FUNCTION despachar_multilinea(text, text, integer[]),
    permiso_http_vigente(text, text) TO :"worker_role";
GRANT SELECT ON identidades_jwt, solicitudes_http, asignaciones_multilinea, operaciones_http
    TO :"worker_role";
GRANT UPDATE (version) ON solicitudes_http TO :"worker_role";
GRANT INSERT (sede, actor, clave, entrada), UPDATE (estado_http, resultado), DELETE
    ON operaciones_http TO :"worker_role";
COMMIT;
