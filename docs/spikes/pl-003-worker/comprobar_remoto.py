"""Comprueba el Worker remoto de PL-003 con sesiones del entorno de ensayo."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPSConnection
import json
import os
from urllib.parse import urlsplit
from uuid import uuid4

from probar import entrada


def verificar(actual, esperado, nombre):
    if actual != esperado:
        raise AssertionError(f"{nombre}: respuesta inesperada.")


class WorkerDeEnsayo:
    def __init__(self, url):
        destino = urlsplit(url)
        if (destino.scheme != "https" or not destino.hostname or destino.username
                or destino.password or destino.path not in ("", "/") or destino.query
                or destino.fragment or destino.hostname in {"medstock.trade", "www.medstock.trade"}):
            raise ValueError("Indica solo el origen HTTPS del Worker privado de ensayo.")
        self.host = destino.hostname
        self.port = destino.port or 443
        acceso_id = os.environ.get("MEDSTOCK_ACCESS_ID")
        acceso_secreto = os.environ.get("MEDSTOCK_ACCESS_SECRET")
        if bool(acceso_id) != bool(acceso_secreto):
            raise ValueError("Para Cloudflare Access indica el ID y el secreto juntos.")
        self.acceso = ({"CF-Access-Client-Id": acceso_id, "CF-Access-Client-Secret": acceso_secreto}
                       if acceso_id else {})

    def pedir(self, metodo, ruta, token=None, clave=None, body=None):
        headers = {"Accept": "application/json", **self.acceso}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if clave:
            headers["Idempotency-Key"] = clave
        payload = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            payload = json.dumps(body)
        conn = HTTPSConnection(self.host, self.port, timeout=25)
        try:
            conn.request(metodo, ruta, headers=headers, body=payload)
            res = conn.getresponse()
            if "application/json" not in res.getheader("Content-Type", ""):
                raise ValueError(f"HTTP {res.status} sin JSON de MedStock. Revisa la URL y Cloudflare Access.")
            return res.status, json.loads(res.read())
        finally:
            conn.close()


def token_de(nombre):
    token = os.environ.get(nombre)
    if not token:
        raise ValueError(f"Configura {nombre} con una sesión de ensayo.")
    return token


def probar_despachos(api, token_a):
    token_b = token_de("MEDSTOCK_JWT_B")
    solicitudes = (
        (token_a, "sol-10", entrada("prop-a", [3] * 10)),
        (token_b, "sol-10-b", entrada("prop-b", [3] * 9 + [4])),
    )
    claves = tuple(f"pl003-{uuid4()}" for _ in solicitudes)

    def despachar(indice, body):
        token, solicitud, _ = solicitudes[indice]
        return api.pedir("POST", f"/v1/sedes/sede-01/solicitudes/{solicitud}/despachos",
                         token, claves[indice], body)

    with ThreadPoolExecutor(max_workers=2) as pool:
        pendientes = [pool.submit(despachar, i, solicitud[2]) for i, solicitud in enumerate(solicitudes)]
        respuestas = [pendiente.result() for pendiente in pendientes]
    verificar(sorted(estado for estado, _ in respuestas), [201, 409], "respuestas de los dos envíos")
    ganador = next(i for i, (estado, _) in enumerate(respuestas) if estado == 201)
    verificar(respuestas[1 - ganador][1].get("codigo"), "STOCK_INSUFICIENTE", "rechazo del otro despacho")
    token, solicitud, body = solicitudes[ganador]
    _, documento = respuestas[ganador]
    verificar(documento["solicitudId"], solicitud, "solicitud despachada")
    verificar(len(documento["asignaciones"]), 20, "asignaciones FEFO")
    verificar(sum(lote["unidades"] for lote in documento["asignaciones"]),
              sum(linea["unidadesEntregar"] for linea in body["lineas"]), "unidades confirmadas")
    verificar(api.pedir("GET", f"/v1/sedes/sede-01/operaciones/{claves[ganador]}", token),
              (200, {"estado": "confirmada", "httpOriginal": 201, "resultado": documento}),
              "recuperación por clave")
    verificar(despachar(ganador, body), respuestas[ganador], "reintento con la solicitud original")
    cambiado = {**body, "lineas": [{**linea, "unidadesEntregar": 2} for linea in body["lineas"]]}
    verificar(despachar(ganador, cambiado), (409, {"codigo": "CLAVE_REUTILIZADA"}),
              "reutilización de clave con otra cantidad")
    print(f"Despacho confirmado: {solicitud}. Documento: {documento['despachoId']}. "
          "Se verificaron recuperación por clave y reintento.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="origen HTTPS privado del Worker de ensayo")
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument("--despachar", action="store_true", help="consumir el stock sintético de una semilla nueva")
    modo.add_argument("--revocado", action="store_true", help="comprobar acceso después de revocar al actor A")
    args = parser.parse_args()
    try:
        api = WorkerDeEnsayo(args.url)
        ruta = f"/v1/sedes/sede-01/operaciones/verificacion-{uuid4()}"
        token_a = token_de("MEDSTOCK_JWT_A")
        if args.revocado:
            verificar(api.pedir("GET", ruta, token_a), (403, {"codigo": "ACCESO_DENEGADO"}),
                      "permiso de Farmacia A revocado")
            print("La API rechazó el token vigente tras revocar el permiso interno.")
            return

        verificar(api.pedir("GET", ruta), (401, {"codigo": "SESION_INVALIDA"}), "sin sesión MedStock")
        verificar(api.pedir("GET", ruta, token_a), (404, {"codigo": "RECURSO_NO_DISPONIBLE"}),
                  "Farmacia A autorizada, clave inexistente")
        otra = token_de("MEDSTOCK_JWT_OTRA")
        verificar(api.pedir("GET", ruta, otra), (403, {"codigo": "ACCESO_DENEGADO"}), "otra sede")
        print("API de ensayo verificada: sin sesión, sede propia y acceso desde otra sede.")
        if args.despachar:
            probar_despachos(api, token_a)
    except (ValueError, AssertionError, OSError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
