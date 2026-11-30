"""Genera la configuración de Wrangler para el ensayo de PL-003."""

import argparse
import json
import os
from pathlib import Path
import re


ROOT = Path(__file__).resolve().parent
HYPERDRIVE_ID = re.compile(r"[0-9a-f]{32}")
ISSUER_SUPABASE = re.compile(r"https://[a-z0-9-]+\.supabase\.co/auth/v1")


def preparar(destino, simulacion):
    if simulacion:
        recurso = "0" * 32
        emisor = "https://proyecto-de-ensayo.supabase.co/auth/v1"
    else:
        recurso = os.environ.get("MEDSTOCK_ENSAYO_HYPERDRIVE_ID", "")
        emisor = os.environ.get("MEDSTOCK_ENSAYO_JWT_ISSUER", "")
        if not HYPERDRIVE_ID.fullmatch(recurso) or recurso == "0" * 32:
            raise ValueError("Configura MEDSTOCK_ENSAYO_HYPERDRIVE_ID con el ID del recurso de ensayo.")
        if not ISSUER_SUPABASE.fullmatch(emisor) or emisor == "https://proyecto-de-ensayo.supabase.co/auth/v1":
            raise ValueError("Configura MEDSTOCK_ENSAYO_JWT_ISSUER con el emisor Supabase de ensayo.")

    plantilla = ROOT / "wrangler.ensayo.example.jsonc"
    config = json.loads(plantilla.read_text(encoding="utf-8"))
    config["main"] = os.path.relpath(ROOT / config["main"], destino.resolve().parent)
    config["hyperdrive"][0]["id"] = recurso
    config["vars"]["PL003_JWT_ISSUER"] = emisor
    destino.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destino", type=Path)
    parser.add_argument("--simulacion", action="store_true", help="usar identificadores ficticios para el dry run")
    args = parser.parse_args()
    try:
        preparar(args.destino, args.simulacion)
    except ValueError as error:
        parser.exit(2, f"{error}\n")
