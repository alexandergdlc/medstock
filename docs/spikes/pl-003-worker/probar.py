"""Ejecuta PL-003 por HTTP en workerd con PostgreSQL local desechable."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from hashlib import sha256
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parent
SQL_BASE = ROOT.parent / "pl-003-postgresql"
WORKERD = os.environ.get("PL003_WORKERD", "workerd")
ACTORES = {
    "farmacia-a": "sede-01",
    "farmacia-b": "sede-01",
    "farmacia-otra": "sede-02",
}
SNAPSHOT = """
SELECT jsonb_build_object(
    'stock', (SELECT jsonb_object_agg(id, saldo) FROM lotes WHERE id LIKE 'producto-%'),
    'atendidas', (SELECT jsonb_object_agg(solicitud || '/' || numero, entregadas)
                 FROM lineas_solicitud_multilinea),
    'versiones', (SELECT jsonb_object_agg(solicitud, version) FROM solicitudes_http),
    'documentos', (SELECT coalesce(jsonb_agg(solicitud ORDER BY solicitud), '[]')
                   FROM despachos_multilinea),
    'asignaciones', (SELECT count(*) FROM asignaciones_multilinea),
    'auditoria', (SELECT count(*) FROM auditoria_multilinea),
    'operaciones', (SELECT coalesce(jsonb_object_agg(clave, estado_http), '{}')
                    FROM operaciones_http)
);
"""


def verificar(actual, esperado, nombre):
    if actual != esperado:
        raise AssertionError(f"{nombre}: esperado {esperado!r}, obtenido {actual!r}")


def mostrar(nombre, datos):
    print(f"{nombre}: {json.dumps(datos, ensure_ascii=False, sort_keys=True)}", flush=True)


def db_env(dsn):
    url = urlsplit(dsn)
    if (url.scheme not in {"postgresql", "postgres"} or url.hostname != "127.0.0.1"
            or url.path != "/medstock_pl003" or not url.username or not url.password
            or not url.port or url.query or url.fragment):
        raise SystemExit("PL003_DATABASE_URL debe apuntar a medstock_pl003 en 127.0.0.1 "
                         "y especificar puerto, usuario y contraseña de ensayo.")
    return {**os.environ, "PGHOST": url.hostname, "PGPORT": str(url.port),
            "PGUSER": unquote(url.username), "PGPASSWORD": unquote(url.password),
            "PGSSLMODE": "disable"}


@contextmanager
def worker_local(schema, jwt):
    with tempfile.TemporaryDirectory(prefix="medstock-worker-") as temp:
        temp = Path(temp)
        principal = "staging.mjs" if jwt else "worker.mjs"
        fuentes = [principal, "api.mjs"]
        if jwt:
            fuentes.append("identidad-jwt.mjs")
        for nombre in fuentes:
            shutil.copyfile(ROOT / nombre, temp / nombre)
        (temp / "postgres.mjs").write_text(
            'export { default } from "./postgres/cf/src/index.js";', encoding="utf-8"
        )
        origen = ROOT / "node_modules" / "postgres"
        verificar(json.loads((origen / "package.json").read_text(encoding="utf-8"))["version"],
                  "3.4.8", "versión de Postgres.js")
        shutil.copytree(origen / "cf", temp / "postgres" / "cf")
        modulos = [*fuentes, *sorted(
            p.relative_to(temp).as_posix() for p in (temp / "postgres").rglob("*.js")
        )]
        entradas = ",\n".join(
            f'(name = "{ruta}", esModule = embed "{ruta}")' for ruta in modulos
        )
        entradas += ',\n(name = "postgres", esModule = embed "postgres.mjs")'
        bindings = '(name = "PL003_DATABASE_URL", fromEnvironment = "PL003_DATABASE_URL")'
        servicios = ""
        if jwt:
            dsn = urlsplit(os.environ["PL003_DATABASE_URL"])
            cuenta = json.dumps(unquote(dsn.username))
            clave = json.dumps(unquote(dsn.password))
            bindings = f'''(name = "HYPERDRIVE", hyperdrive = (
                designator = (name = "postgres-local"), database = "medstock_pl003",
                user = {cuenta}, password = {clave}, scheme = "postgres"
              )),
              (name = "PL003_JWT_ISSUER", text = {json.dumps(jwt["issuer"])}),
              (name = "JWKS_PRUEBA", service = (name = "emisor-local"))'''
            (temp / "emisor.mjs").write_text(
                'export default {fetch(request) {'
                'if (new URL(request.url).pathname !== "/auth/v1/.well-known/jwks.json") '
                'return new Response(null, {status: 404});'
                f'return Response.json({json.dumps(jwt["jwks"])});'
                '}};', encoding="utf-8"
            )
            servicios = f'''
              (name = "postgres-local", external = (address = "127.0.0.1:{dsn.port}", tcp = ())),
              (name = "emisor-local", worker = (compatibilityDate = "2026-11-29",
                modules = [(name = "emisor.mjs", esModule = embed "emisor.mjs")])),
            '''
        with socket.socket() as socket_local:
            socket_local.bind(("127.0.0.1", 0))
            puerto = socket_local.getsockname()[1]
        config = temp / "workerd.capnp"
        config.write_text(f'''
using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [
    (name = "medstock", worker = (
      compatibilityDate = "2026-11-29",
      modules = [
        {entradas}
      ],
      bindings = [
        {bindings},
        (name = "PL003_SCHEMA", fromEnvironment = "PL003_SCHEMA")
      ]
    )),
    {servicios}
    (name = "internet", network = (allow = ["127.0.0.1/32"]))
  ],
  sockets = [(name = "http", address = "127.0.0.1:{puerto}", http = (), service = "medstock")]
);
''', encoding="utf-8")
        with (temp / "workerd.log").open("w+", encoding="utf-8") as logs:
            comando = [WORKERD, "serve"]
            if jwt:
                comando.append("--experimental")
            with subprocess.Popen([*comando, str(config)],
                                  env={**os.environ, "PL003_SCHEMA": schema},
                                  stdout=logs, stderr=logs) as worker:
                try:
                    limite = time.monotonic() + 8
                    while time.monotonic() < limite and worker.poll() is None:
                        try:
                            estado, _ = http(puerto, "GET", "/")
                            verificar(estado, 404, "ruta de prueba del runtime")
                            break
                        except OSError:
                            time.sleep(0.05)
                    else:
                        raise RuntimeError("workerd no quedó listo en loopback")
                    yield puerto, temp / "workerd.log"
                except Exception:
                    logs.seek(0)
                    print(logs.read()[-5000:], flush=True)
                    raise
                finally:
                    if worker.poll() is None:
                        worker.terminate()
                        try:
                            worker.wait(timeout=4)
                        except subprocess.TimeoutExpired:
                            worker.kill()
                            worker.wait()


def http(puerto, metodo, ruta, token=None, clave=None, body=None, descartar=False):
    conn = HTTPConnection("127.0.0.1", puerto, timeout=19)
    headers = {}
    if token is not None:
        headers["Authorization"] = f"Bearer {token}"
    if clave is not None:
        headers["Idempotency-Key"] = clave
    payload = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        payload = json.dumps(body)
    try:
        conn.request(metodo, ruta, body=payload, headers=headers)
        respuesta = conn.getresponse()
        if descartar:
            respuesta.close()
            return respuesta.status, None
        return respuesta.status, json.loads(respuesta.read())
    finally:
        conn.close()


def entrada(propuesta, cantidades):
    return {
        "versionSolicitud": 1, "propuestaId": propuesta,
        "lineas": [{"lineaId": str(i), "unidadesEntregar": n}
                   for i, n in enumerate(cantidades, start=1)],
    }


def probar(puerto, logs, psql, env, schema, db, tokens, jwt):
    def post(actor="farmacia-a", clave="intento-a", body=None, sede="sede-01",
             solicitud="sol-10", descartar=False):
        ruta = f"/v1/sedes/{sede}/solicitudes/{solicitud}/despachos"
        return http(puerto, "POST", ruta, tokens.get(actor), clave,
                    body if body is not None else entrada_a, descartar)

    def recuperar(actor, clave="intento-a"):
        return http(puerto, "GET", f"/v1/sedes/sede-01/operaciones/{clave}", tokens[actor])

    def esperar(consulta, nombre):
        limite = time.monotonic() + 6
        while time.monotonic() < limite:
            if db(consulta) == "t":
                return
            time.sleep(0.05)
        raise AssertionError(f"Sin evidencia de {nombre}")

    def snapshot():
        return json.loads(db(SNAPSHOT))

    entrada_a = entrada("prop-a", [3] * 10)
    entrada_b = entrada("prop-b", [3] * 9 + [4])
    inicial = snapshot()
    verificar(post(None), (401, {"codigo": "SESION_INVALIDA"}), "sesión ausente")
    verificar(post("farmacia-otra"), (403, {"codigo": "ACCESO_DENEGADO"}), "Farmacia de otra sede")
    verificar(post("farmacia-otra", sede="sede-02"), (404, {"codigo": "RECURSO_NO_DISPONIBLE"}),
              "solicitud ajena con permiso solo en sede-02")
    if jwt:
        ruta = "/v1/sedes/sede-01/solicitudes/sol-10/despachos"
        for escenario, token in jwt["invalidos"].items():
            verificar(http(puerto, "POST", ruta, token, "intento-a", entrada_a),
                      (401, {"codigo": "SESION_INVALIDA"}), f"JWT {escenario}")
        mostrar("JWT de ensayo", {"algoritmo": "ES256", "casos_rechazados": sorted(jwt["invalidos"]),
                                  "conexion": "binding Hyperdrive de workerd"})
    verificar(snapshot(), inicial, "estado ante accesos denegados")
    mostrar("Accesos rechazados", {"sin_sesion": 401, "otra_sede": 403, "solicitud_ajena": 404})

    db("UPDATE control_ensayo SET solicitud_con_fallo = 'sol-10' WHERE id = 1;")
    verificar(post(), (503, {"codigo": "RESULTADO_INCIERTO"}), "fallo diferido antes del COMMIT")
    if '"sqlstate":"P0030"' not in logs.read_text(encoding="utf-8"):
        raise AssertionError("No se observó el fallo diferido de la base de ensayo")
    verificar(snapshot(), inicial, "rollback de stock, solicitud, despacho, auditoría y clave")
    verificar(recuperar("farmacia-a")[0], 404, "clave ausente tras rollback")
    mostrar("Fallo al confirmar", {"http": 503, "sqlstate": "P0030", "rollback_completo": True})
    db("UPDATE control_ensayo SET solicitud_con_fallo = NULL, solicitud_retenida = 'sol-10' WHERE id = 1;")

    control = f"{schema}-control"
    with ThreadPoolExecutor(max_workers=3) as paralelo:
        with subprocess.Popen(psql, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, text=True, encoding="utf-8") as control_sql:
            control_sql.stdin.write(f'''
                SET search_path TO "{schema}", pg_catalog;
                SET application_name = '{control}';
                BEGIN;
                SELECT id FROM control_ensayo WHERE id = 1 FOR UPDATE;
                SELECT 'listo';
            ''')
            control_sql.stdin.flush()
            esperar(f"""
                SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                  WHERE application_name = '{control}' AND state = 'idle in transaction'
                    AND query LIKE 'SELECT ''listo''%');
            """, "bloqueo de control")
            a = paralelo.submit(post, descartar=True)
            esperar(f"""
                SELECT EXISTS (
                    SELECT 1 FROM pg_stat_activity AS a
                    JOIN pg_stat_activity AS gate ON gate.pid = ANY(pg_blocking_pids(a.pid))
                    WHERE a.application_name = 'medstock-pl003-http' AND gate.application_name = '{control}'
                );
            """, "A en espera antes de confirmar")
            b = paralelo.submit(post, "farmacia-b", "intento-b", entrada_b,
                                "sede-01", "sol-10-b")
            esperar(f"""
                SELECT EXISTS (
                    SELECT 1 FROM pg_stat_activity AS b
                    JOIN pg_stat_activity AS a ON a.pid = ANY(pg_blocking_pids(b.pid))
                    JOIN pg_stat_activity AS gate ON gate.pid = ANY(pg_blocking_pids(a.pid))
                    WHERE a.application_name = 'medstock-pl003-http'
                      AND b.application_name = 'medstock-pl003-http' AND gate.application_name = '{control}'
                );
            """, "B bloqueada por A")
            repetida = paralelo.submit(post)
            esperar(f'''
                SELECT EXISTS (
                    SELECT 1 FROM pg_stat_activity AS d
                    JOIN pg_stat_activity AS a ON a.pid = ANY(pg_blocking_pids(d.pid))
                    JOIN pg_stat_activity AS gate ON gate.pid = ANY(pg_blocking_pids(a.pid))
                    WHERE d.application_name = 'medstock-pl003-http'
                      AND d.query LIKE '%INSERT INTO operaciones_http%'
                      AND gate.application_name = '{control}'
                );
            ''', "repetición simultánea en espera por la misma clave")
            control_sql.communicate("COMMIT;\n", timeout=10)
            verificar(control_sql.returncode, 0, "liberar el bloqueo de control")
            verificar(a.result(), (201, None), "respuesta original descartada")
            verificar(b.result(), (409, {"codigo": "STOCK_INSUFICIENTE"}), "B sin stock")
            repetida_http, repetida_doc = repetida.result()
            verificar(repetida_http, 201, "repetición simultánea confirmada")
    mostrar("Contención observada", {"A": 201, "B": 409, "misma_clave_en_paralelo": 201,
                                    "lineas_por_despacho": 10})

    estado, recuperada = recuperar("farmacia-a")
    verificar(estado, 200, "consulta de A")
    verificar(recuperada["httpOriginal"], 201, "HTTP original recuperado")
    documento = recuperada["resultado"]
    verificar(repetida_doc, documento, "la repetición concurrente recupera el mismo documento")
    verificar(len(documento["asignaciones"]), 20, "asignaciones recuperadas")
    verificar(sum(x["unidades"] for x in documento["asignaciones"]), 30, "unidades recuperadas")
    for linea in range(1, 11):
        verificar(documento["asignaciones"][2 * linea - 2:2 * linea], [
            {"lineaId": linea, "loteId": f"producto-{linea:02d}-proximo", "unidades": 2},
            {"lineaId": linea, "loteId": f"producto-{linea:02d}-posterior", "unidades": 1},
        ], f"FEFO línea {linea}")

    confirmado = snapshot()
    verificar(confirmado, {
        "stock": {f"producto-{i:02d}-{lote}": saldo for i in range(1, 11)
                  for lote, saldo in (("proximo", 0), ("posterior", 3))},
        "atendidas": {f"{sol}/{i}": n for i in range(1, 11)
                      for sol, n in (("sol-10", 3), ("sol-10-b", 0))},
        "versiones": {"sol-10": 2, "sol-10-b": 1},
        "documentos": ["sol-10"], "asignaciones": 20, "auditoria": 1,
        "operaciones": {"intento-a": 201, "intento-b": 409},
    }, "conciliación después de ambos despachos")
    verificar(post(body={**entrada_a, "lineas": list(reversed(entrada_a["lineas"]))}),
              (201, documento), "reintento con el mismo contenido")
    verificar(post(body=entrada("prop-a", [2] * 10)),
              (409, {"codigo": "CLAVE_REUTILIZADA"}), "misma clave con otras cantidades")
    verificar(post("farmacia-b", "intento-b", entrada_b, solicitud="sol-10-b"),
              (409, {"codigo": "STOCK_INSUFICIENTE"}), "reintento del rechazo terminal")
    verificar(recuperar("farmacia-b", "intento-b"), (200, {
        "estado": "rechazada", "httpOriginal": 409, "resultado": {"codigo": "STOCK_INSUFICIENTE"},
    }), "recuperación de B")
    verificar(recuperar("farmacia-b")[0], 404, "una clave de otro actor")
    mostrar("Recuperación por clave", {"consulta": 200, "reintento": 201,
                                      "cambio_de_cantidad": 409, "documentos": 1})

    db("UPDATE permisos_http SET vigente = false WHERE actor = 'farmacia-a' AND sede = 'sede-01';")
    verificar(post(), (403, {"codigo": "ACCESO_DENEGADO"}), "reintento tras revocar el permiso")
    verificar(recuperar("farmacia-a")[0], 403, "consulta tras revocar el permiso")
    verificar(snapshot(), confirmado, "estado tras reintentos y revocación")
    mostrar("Permiso revocado", {"consulta": 403, "despacho": 403, "stock_sin_cambios": True})


def main(modo_jwt):
    env = db_env(os.environ.get("PL003_DATABASE_URL", ""))
    schema = f"pl003_http_{secrets.token_hex(6)}"
    psql = ["psql", "-XAtqw", "-d", "medstock_pl003", "-v", "ON_ERROR_STOP=1",
            "-v", f"schema={schema}"]

    def ejecutar(sentencias):
        return subprocess.run(psql, input=sentencias, env=env, text=True,
                              encoding="utf-8", capture_output=True, timeout=18, check=True).stdout.strip()

    def db(sentencias):
        return ejecutar(f'SET search_path TO "{schema}", pg_catalog;\n{sentencias}')

    print(subprocess.check_output([WORKERD, "--version"], text=True).strip(), flush=True)
    mostrar("PostgreSQL", ejecutar("SHOW server_version;"))
    ejecutar((SQL_BASE / "despacho.sql").read_text(encoding="utf-8"))
    try:
        db((SQL_BASE / "despacho_multilinea.sql").read_text(encoding="utf-8"))
        db((ROOT / "fixtures.sql").read_text(encoding="utf-8"))
        tokens = {actor: secrets.token_urlsafe(32) for actor in ACTORES}
        for actor, sede in ACTORES.items():
            huella = sha256(tokens[actor].encode()).hexdigest()
            db(f"""
                INSERT INTO identidades_http VALUES ('{huella}', '{actor}');
                INSERT INTO permisos_http (actor, sede) VALUES ('{actor}', '{sede}');
            """)
        jwt = None
        if modo_jwt:
            jwt = json.loads(subprocess.check_output(["node", str(ROOT / "firmar-ensayo.mjs")], text=True))
            for actor, sujeto in jwt["sujetos"].items():
                db(f"INSERT INTO identidades_jwt VALUES ('{jwt['issuer']}', '{sujeto}', '{actor}');")
            tokens = jwt["tokens"]
        with worker_local(schema, jwt) as (puerto, logs):
            probar(puerto, logs, psql, env, schema, db, tokens, jwt)
    finally:
        ejecutar(f'DROP SCHEMA "{schema}" CASCADE;')
    print("PL-003 HTTP: comprobaciones superadas.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jwt", action="store_true", help="usar tokens ES256 y el binding Hyperdrive local")
    main(parser.parse_args().jwt)
