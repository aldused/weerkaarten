"""Controle van de cumulatieve neerslag van HARMONIE 46.

De som sinds de modelstart hoort nooit te dalen. KNMI-bestanden bevatten soms
een uurveld waarin dat in losse cellen wel gebeurt. Zo'n veld kan zowel te laag
als te hoog zijn: na een te laag uur volgt een schijnbare neerslagpiek, voor een
daling kan er een staan. Daarom vervallen in een geraakte cel ook het uur ervoor
en het uur erna. Vervallen waarden zijn NaN en nooit nul.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

TOLERANTIE = 0.05     # mm; kleinere dalingen zijn GRIB-afronding
MAX_FRACTIE = 0.01    # aandeel cellen met een fout; daarboven vervalt alle neerslag


@dataclass
class Neerslag:
    status: str                      # goed | deels | weg
    fractie: float                   # aandeel cellen met minstens één daling
    cellen: int
    uren: list[int]                  # uren (lead) met een daling
    uur: list[np.ndarray] = field(default_factory=list)
    som: list[np.ndarray] = field(default_factory=list)


def controleer(sommen, tolerantie: float = TOLERANTIE, max_fractie: float = MAX_FRACTIE) -> Neerslag:
    if len(sommen) < 2 or any(s is None for s in sommen):
        raise ValueError("Neerslagsom ontbreekt")
    if any(s.shape != sommen[0].shape for s in sommen):
        raise ValueError("Neerslagrooster wisselt binnen de run")
    velden = np.stack([np.asarray(s, dtype=np.float64) for s in sommen])
    verschil = np.diff(velden, axis=0)
    with np.errstate(invalid="ignore"):
        fout = ~np.isfinite(verschil) | (verschil < -tolerantie)
    geraakt = fout.any(axis=0)
    cellen, fractie = int(geraakt.sum()), float(geraakt.mean())
    uren = [int(i) + 1 for i in np.flatnonzero(fout.any(axis=(1, 2)))]
    if fractie > max_fractie:
        return Neerslag("weg", fractie, cellen, uren)

    weg = fout.copy()
    weg[1:] |= fout[:-1]
    weg[:-1] |= fout[1:]
    uur = np.where(weg, np.nan, np.maximum(verschil, 0))
    # NaN loopt door: elke som over een vervallen uur is ook onbekend.
    som = np.cumsum(uur, axis=0)
    return Neerslag("deels" if cellen else "goed", fractie, cellen, uren, list(uur), list(som))


def ontbrekende_cellen(velden) -> dict[str, list[int]]:
    """Per uur (lead) de vlakke rij-voor-rij-index van cellen zonder gegevens."""
    uit = {}
    for lead, veld in enumerate(velden, 1):
        index = np.flatnonzero(~np.isfinite(veld))
        if index.size:
            uit[str(lead)] = index.tolist()
    return uit


def lees_uur(veld, meta: dict, lead: int, som: bool = False):
    """Zet ontbrekende cellen in een gelezen uurveld (som=True: som sinds de start) op NaN."""
    uit = np.array(veld, dtype=np.float64)
    lijst = (meta.get("neerslag_controle") or {}).get("ontbrekend") or {}
    for uur, index in lijst.items():
        if int(uur) == lead or (som and int(uur) < lead):
            uit.reshape(-1)[index] = np.nan
    return uit
