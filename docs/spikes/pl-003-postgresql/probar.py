"""Ejecuta PL-003 contra un PostgreSQL local y desechable usando psql."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import subprocess
import time
from uuid import uuid4

from probar_multilinea import probar_multilinea


DATABASE = "medstock_pl003"
SCRIPT = Path(__file__).with_name("despacho.sql")
PROCESS_TIMEOUT = 25
OBSERVATION_TIMEOUT = 8
SNAPSHOT = """
SELECT jsonb_build_object(
    'stock', (SELECT jsonb_object_agg(id, saldo) FROM lotes),
    'entregadas', (SELECT jsonb_object_agg(id, entregadas) FROM solicitudes),
    'operaciones', (SELECT coalesce(jsonb_object_agg(clave, resultado), '{}') FROM operaciones),
    'documentos', (SELECT coalesce(jsonb_object_agg(clave, to_jsonb(d) - 'clave'), '{}')
                   FROM despachos AS d),
    'lineas', (SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY despacho, orden), '[]')
                FROM lineas_despacho AS l),
    'auditoria', (SELECT coalesce(jsonb_object_agg(despacho, to_jsonb(a) - 'despacho'), '{}')
                  FROM auditoria AS a)
);
"""


def verificar(actual, esperado, nombre):
    if actual != esperado:
        raise AssertionError(f"{nombre}: esperado {esperado!r}, obtenido {actual!r}")


def mostrar(nombre, datos):
    print(f"{nombre}: {json.dumps(datos, ensure_ascii=False, sort_keys=True)}", flush=True)


def probar(contenedor):
    schema = f"pl003_{uuid4().hex[:12]}"
    psql = ["docker", "exec", "-i", contenedor] if contenedor else []
    psql += ["psql", "-XAtqw", "-d", DATABASE, "-v", "ON_ERROR_STOP=1", "-v", f"schema={schema}"]

    def ejecutar(sentencias, *, error=None):
        result = subprocess.run(psql, input=sentencias, text=True, capture_output=True,
                                encoding="utf-8", timeout=PROCESS_TIMEOUT, check=False)
        if error is None and result.returncode:
            raise RuntimeError(result.stderr.strip())
        if error is not None and (not result.returncode or error not in result.stderr):
            raise AssertionError(f"Se esperaba SQLSTATE {error}: {result.stderr}")
        return result.stdout.splitlines()

    def sesion(sentencias):
        return f'SET statement_timeout = \'18s\'; SET search_path TO "{schema}", pg_catalog;\n{sentencias}'

    def tocar_stock(sentencias, *, error=None):
        return ejecutar(sesion(sentencias), error=error)

    def json_unico(sentencias):
        (linea,) = tocar_stock(sentencias)
        return json.loads(linea)

    def esperar(consulta, nombre):
        limite = time.monotonic() + OBSERVATION_TIMEOUT
        while time.monotonic() < limite:
            if ejecutar(consulta) == ["t"]:
                return
            time.sleep(0.05)
        raise AssertionError(f"No se observó {nombre}")

    def competir(primera, segunda, escenario, *, error_segunda=None):
        sesion_a, sesion_b = f"{schema}_a", f"{schema}_b"
        with ThreadPoolExecutor(max_workers=1) as paralelo:
            with subprocess.Popen(psql, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE, text=True, encoding="utf-8") as escritor_a:
                escritor_a.stdin.write(sesion(f'''
                    SET application_name = '{sesion_a}';
                    BEGIN ISOLATION LEVEL READ COMMITTED;
                    {primera}
                    SELECT 'a preparada';
                '''))
                escritor_a.stdin.flush()
                esperar(f'''
                    SELECT EXISTS (
                        SELECT 1 FROM pg_stat_activity
                        WHERE application_name = '{sesion_a}' AND state = 'idle in transaction'
                          AND query LIKE 'SELECT ''a preparada''%'
                    );
                ''', f"A en espera de COMMIT ({escenario})")
                escritor_b = paralelo.submit(
                    tocar_stock,
                    f"SET application_name = '{sesion_b}'; BEGIN ISOLATION LEVEL READ COMMITTED;\n"
                    + "\\set VERBOSITY verbose\n" + f"{segunda} COMMIT;",
                    error=error_segunda,
                )
                esperar(f'''
                    SELECT EXISTS (
                        SELECT 1 FROM pg_stat_activity AS bloqueada
                        JOIN pg_stat_activity AS bloqueante
                          ON bloqueante.pid = ANY(pg_blocking_pids(bloqueada.pid))
                        WHERE bloqueada.application_name = '{sesion_b}'
                          AND bloqueante.application_name = '{sesion_a}'
                    );
                ''', f"B bloqueada por A ({escenario})")
                mostrar("Contención observada en pg_blocking_pids", escenario)
                salida, error = escritor_a.communicate("COMMIT;\n", timeout=PROCESS_TIMEOUT)
                verificar(escritor_a.returncode, 0, error)
                *resultado_a, marca_a = salida.splitlines()
                verificar(marca_a, "a preparada", "marcador A")
                return resultado_a, escritor_b.result(timeout=PROCESS_TIMEOUT)

    inicio = time.monotonic()
    (version,) = ejecutar("SHOW server_version;")
    mostrar("PostgreSQL", version)
    ejecutar(SCRIPT.read_text(encoding="utf-8"))
    try:
        confirmado = {
            "estado": "confirmado", "entregadas": 7,
            "lotes": [{"lote": "lote-proximo", "unidades": 5},
                      {"lote": "lote-posterior", "unidades": 2}],
        }
        rechazado = {"estado": "stock_insuficiente", "disponible": 3, "entregadas": 0}
        primera = "SELECT despachar('op-a', 'sol-a', 7);"
        segunda = "SELECT despachar('op-b', 'sol-b', 7);"

        (resultado_a,), (resultado_b,) = competir(primera, segunda, "una línea")

        verificar(json.loads(resultado_a), confirmado, "despacho A y orden FEFO")
        verificar(json.loads(resultado_b), rechazado, "despacho B tras el lock")
        mostrar("A", json.loads(resultado_a))
        mostrar("B", json.loads(resultado_b))
        conciliado = json_unico(SNAPSHOT)
        esperado = {
            "stock": {"lote-proximo": 0, "lote-posterior": 3},
            "entregadas": {"sol-a": 7, "sol-b": 0, "sol-fallo": 0},
            "operaciones": {"op-a": confirmado, "op-b": rechazado},
            "documentos": {"op-a": {"solicitud": "sol-a", "unidades": 7}},
            "lineas": [
                {"despacho": "op-a", "orden": 1, "lote": "lote-proximo", "unidades": 5},
                {"despacho": "op-a", "orden": 2, "lote": "lote-posterior", "unidades": 2},
            ],
            "auditoria": {"op-a": {"evento": "despacho_confirmado", "detalle": confirmado}},
        }
        verificar(conciliado, esperado, "conciliación de los dos escritores")
        mostrar("Después de A y B", conciliado)

        verificar(json_unico(primera), confirmado, "reintento de A")
        verificar(json_unico(segunda), rechazado, "reintento de B")
        tocar_stock("\\set VERBOSITY verbose\nSELECT despachar('op-a', 'sol-a', 6);", error="22023")
        verificar(json_unico(SNAPSHOT), conciliado, "estado después de reintentos y colisión")
        mostrar("Reintentos", {"mismo_resultado": True, "contenido_distinto_sqlstate": "22023",
                              "estado_sin_cambios": True})

        tercera = "SELECT despachar('op-fallo', 'sol-fallo', 2);"
        salida_fallo = tocar_stock(
            f"\\set VERBOSITY verbose\nBEGIN ISOLATION LEVEL READ COMMITTED;\n{tercera}\n"
            f"{SNAPSHOT}\nSELECT 1 / 0;\nCOMMIT;",
            error="22012",
        )
        resultado_previo, estado_previo = map(json.loads, salida_fallo)
        confirmado_c = {"estado": "confirmado", "entregadas": 2,
                        "lotes": [{"lote": "lote-posterior", "unidades": 2}]}
        verificar(resultado_previo, confirmado_c, "resultado provisional de C")
        esperado_c = {
            "stock": {"lote-proximo": 0, "lote-posterior": 1},
            "entregadas": {**esperado["entregadas"], "sol-fallo": 2},
            "operaciones": {**esperado["operaciones"], "op-fallo": confirmado_c},
            "documentos": {**esperado["documentos"], "op-fallo": {"solicitud": "sol-fallo", "unidades": 2}},
            "lineas": [*esperado["lineas"], {"despacho": "op-fallo", "orden": 1,
                                            "lote": "lote-posterior", "unidades": 2}],
            "auditoria": {**esperado["auditoria"],
                          "op-fallo": {"evento": "despacho_confirmado", "detalle": confirmado_c}},
        }
        verificar(estado_previo, esperado_c, "estado provisional de C antes del fallo")
        verificar(json_unico(SNAPSHOT), conciliado, "rollback de todas las escrituras de C")
        mostrar("Fallo", {"sqlstate": "22012", "escrituras_provisionales_verificadas": True,
                         "rollback_completo": True})
        verificar(json_unico(tercera), confirmado_c, "reintento de C tras rollback")
        verificar(json_unico(SNAPSHOT), esperado_c, "conciliación después del reintento de C")
        mostrar("Reintento después de rollback", {"resultado": confirmado_c, "stock": esperado_c["stock"]})
        probar_multilinea(tocar_stock, json_unico, competir, verificar, mostrar)
    finally:
        ejecutar(f'DROP SCHEMA "{schema}" CASCADE;')

    mostrar("Duración total del guion en segundos", round(time.monotonic() - inicio, 3))
    print("PL-003 SQL: comprobaciones superadas.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--docker", metavar="CONTENEDOR",
                        help="usar el psql de un contenedor PostgreSQL local")
    probar(parser.parse_args().docker)
