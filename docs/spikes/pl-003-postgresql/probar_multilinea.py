"""Comprobaciones adicionales de CU-008 con solicitudes de diez líneas."""

import json
from pathlib import Path


SCRIPT = Path(__file__).with_name("despacho_multilinea.sql")
SNAPSHOT = """
SELECT jsonb_build_object(
    'stock', (SELECT jsonb_object_agg(id, saldo) FROM lotes WHERE id LIKE 'producto-%'),
    'entregadas', (SELECT jsonb_object_agg(solicitud, por_linea)
                  FROM (SELECT solicitud, jsonb_object_agg(numero, entregadas) AS por_linea
                        FROM lineas_solicitud_multilinea GROUP BY solicitud) AS saldos),
    'documentos', (SELECT coalesce(jsonb_object_agg(clave, to_jsonb(d) - 'clave'), '{}')
                   FROM despachos_multilinea AS d),
    'asignaciones', (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY linea, orden), '[]')
                     FROM asignaciones_multilinea AS a),
    'auditoria', (SELECT coalesce(jsonb_object_agg(despacho, evento), '{}')
                  FROM auditoria_multilinea)
);
"""


def probar_multilinea(ejecutar, leer_json, competir, verificar, mostrar):
    ejecutar(SCRIPT.read_text(encoding="utf-8"))
    inicial = leer_json(SNAPSHOT)
    destino = "SELECT despachar_multilinea('op-10', 'sol-10', array_fill(3, ARRAY[10]));"
    contraria = "SELECT despachar_multilinea('op-10-b', 'sol-10-b', array_fill(3, ARRAY[9]) || 4);"
    verboso = "\\set VERBOSITY verbose\n"

    # La falta de stock corresponde a la última línea. Las nueve anteriores
    # atraviesan la función de asignación antes de que falle el despacho.
    ejecutar("UPDATE lotes SET saldo = 0 WHERE id = 'producto-10-posterior';")
    sin_stock = leer_json(SNAPSHOT)
    ejecutar(verboso + destino, error="P0001: stock insuficiente para producto-10")
    verificar(leer_json(SNAPSHOT), sin_stock, "rollback por falta de stock en la línea 10")
    mostrar("Diez líneas sin stock en la última", {"linea_rechazada": 10, "rollback_completo": True})
    ejecutar("UPDATE lotes SET saldo = 4 WHERE id = 'producto-10-posterior';")
    verificar(leer_json(SNAPSHOT), inicial, "restauración del fixture")

    lotes_esperados = []
    saldos_esperados = {}
    for linea in range(1, 11):
        producto = f"producto-{linea:02d}"
        for orden, (serie, descuento, saldo) in enumerate(
            (("proximo", 2, 0), ("posterior", 1, 3)), start=1
        ):
            lote = f"{producto}-{serie}"
            lotes_esperados.append({"despacho": "op-10", "solicitud": "sol-10", "linea": linea,
                                    "orden": orden, "lote": lote, "unidades": descuento})
            saldos_esperados[lote] = saldo
    esperado = {
        "stock": saldos_esperados,
        "entregadas": {
            "sol-10": {str(linea): 3 for linea in range(1, 11)},
            "sol-10-b": {str(linea): 0 for linea in range(1, 11)},
        },
        "documentos": {"op-10": {"solicitud": "sol-10", "unidades_por_linea": [3] * 10}},
        "asignaciones": lotes_esperados,
        "auditoria": {"op-10": "despacho_confirmado"},
    }

    clave, estado_provisional = ejecutar(
        f"{verboso}BEGIN;\n{destino}\n{SNAPSHOT}\nSELECT 1 / 0;\nCOMMIT;",
        error="22012",
    )
    verificar(clave, "op-10", "clave provisional")
    verificar(json.loads(estado_provisional), esperado, "diez líneas escritas antes del fallo")
    verificar(leer_json(SNAPSHOT), inicial, "rollback del documento y sus diez líneas")
    mostrar("Diez líneas con fallo previo al COMMIT", {"sqlstate": "22012", "rollback_completo": True})

    resultado_a, resultado_b = competir(
        destino, contraria, "diez líneas",
        error_segunda="P0001: stock insuficiente para producto-01",
    )
    verificar(resultado_a, ["op-10"], "A confirma con la misma clave tras el fallo")
    verificar(resultado_b, [], "B no confirma el documento")
    mostrar("Competencia multilínea", {
        "solicitudes": 2, "documento_confirmado": "op-10", "linea_rechazada_b": 10,
        "stock_disponible_producto_01": 3, "cantidad_solicitada_b": 4,
    })
    verificar(leer_json(SNAPSHOT), esperado, "conciliación FEFO del despacho de diez líneas")
    verificar(ejecutar(destino), ["op-10"], "reintento con el mismo contenido")
    ejecutar(
        verboso + "SELECT despachar_multilinea('op-10', 'sol-10', array_fill(2, ARRAY[10]));",
        error="22023",
    )
    verificar(leer_json(SNAPSHOT), esperado, "estado después de reintento y colisión multilínea")
    mostrar("Diez líneas confirmadas", {
        "lineas": 10, "unidades": 30, "asignaciones_fefo": 20,
        "documentos": 1, "eventos_auditoria": 1, "reintento_sin_duplicados": True,
    })
