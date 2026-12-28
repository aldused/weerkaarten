#!/usr/bin/env python3
"""Centrale toegang tot Cloudflare R2 (S3-API) zonder sleutels in de code.

De sleutels komen uit, in deze volgorde:
  1. de omgevingsvariabelen R2_ACCESS_KEY_ID en R2_SECRET_ACCESS_KEY
     (alleen als ze allebei gezet zijn);
  2. het bestand ~/.config/weerlab/r2.env, buiten de repo, chmod 600:
         R2_ACCESS_KEY_ID=...
         R2_SECRET_ACCESS_KEY=...

Het bestand wordt door Python zelf gelezen. launchd-jobs hebben een kale
omgeving, dus een `export` in een shellprofiel zou daar niet werken.

Gebruik:
    from r2_credentials import r2_client          # vanuit scripts/*.py
    from scripts.r2_credentials import r2_client  # vanuit de repo-root
    s3 = r2_client()

Controle, toont nooit sleutelwaarden en schrijft nooit iets:
    python3 scripts/r2_credentials.py             # alleen lokaal
    python3 scripts/r2_credentials.py --online    # leestest per bucket
"""
from __future__ import annotations

import os
import stat
import sys
from pathlib import Path

NAMEN = ("R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")
BUCKETS = ("weerlab-harmonie", "weerlab-dagdata")
# Het account-id in dit adres is geen geheim.
ENDPOINT = "https://05da71c7c88b8ce49fbb2c2d0a570416.r2.cloudflarestorage.com"


class R2SleutelFout(RuntimeError):
    """De R2-sleutels ontbreken of zijn onvolledig."""


def bestand_pad() -> Path:
    ander = os.environ.get("WEERLAB_R2_ENV")
    return Path(ander) if ander else Path.home() / ".config" / "weerlab" / "r2.env"


def _lees_bestand(pad: Path) -> dict[str, str]:
    waarden: dict[str, str] = {}
    for regel in pad.read_text(encoding="utf-8").splitlines():
        regel = regel.strip()
        if not regel or regel.startswith("#") or "=" not in regel:
            continue
        naam, waarde = regel.split("=", 1)
        naam = naam.strip().removeprefix("export ").strip()
        if naam in NAMEN:
            waarden[naam] = waarde.strip().strip("\"'")
    return waarden


def laad_sleutels() -> tuple[str, str, str]:
    """Geef (access key id, secret access key, herkomst)."""
    uit_omgeving = [os.environ.get(naam, "").strip() for naam in NAMEN]
    if all(uit_omgeving):
        return uit_omgeving[0], uit_omgeving[1], "omgevingsvariabelen"

    pad = bestand_pad()
    try:
        waarden = _lees_bestand(pad)
    except OSError as exc:
        raise R2SleutelFout(
            f"R2-sleutels niet gevonden: {pad} is niet leesbaar ({exc.strerror}) "
            f"en {' / '.join(NAMEN)} staan niet in de omgeving"
        ) from None
    ontbreekt = [naam for naam in NAMEN if not waarden.get(naam)]
    if ontbreekt:
        raise R2SleutelFout(f"R2-sleutels onvolledig: {', '.join(ontbreekt)} ontbreekt in {pad}")
    return waarden[NAMEN[0]], waarden[NAMEN[1]], str(pad)


def r2_client():
    """boto3-client voor R2."""
    sleutel_id, geheim, _ = laad_sleutels()
    import boto3

    return boto3.client(
        "s3",
        endpoint_url=ENDPOINT,
        aws_access_key_id=sleutel_id,
        aws_secret_access_key=geheim,
        region_name="auto",
    )


def main() -> int:
    try:
        _, _, herkomst = laad_sleutels()
    except R2SleutelFout as exc:
        print(f"FOUT: {exc}", file=sys.stderr)
        return 1
    print(f"R2-sleutels gevonden via {herkomst}")

    pad = bestand_pad()
    if pad.exists() and stat.S_IMODE(pad.stat().st_mode) & 0o077:
        print(f"LET OP: {pad} is leesbaar voor anderen; voer uit: chmod 600 {pad}")

    if "--online" not in sys.argv[1:]:
        return 0
    from botocore.exceptions import BotoCoreError, ClientError

    s3 = r2_client()
    fouten = 0
    for bucket in BUCKETS:
        try:
            s3.list_objects_v2(Bucket=bucket, MaxKeys=1)
            print(f"  {bucket}: leestoegang in orde")
        except ClientError as exc:
            fouten += 1
            print(f"  {bucket}: GEWEIGERD (HTTP {exc.response['ResponseMetadata']['HTTPStatusCode']})")
        except (BotoCoreError, ValueError) as exc:
            fouten += 1
            print(f"  {bucket}: FOUT ({type(exc).__name__})")
    return 1 if fouten else 0


if __name__ == "__main__":
    sys.exit(main())
