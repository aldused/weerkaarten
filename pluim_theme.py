"""Weerlab-pluimstijl voor Python/matplotlib.

Leest de centrale configuratie uit weerlab/pluim-theme.js (het blok tussen
THEME-JSON-START en THEME-JSON-END), zodat Python- en webpluimen altijd
dezelfde kleuren, diktes en lijnpatronen gebruiken. Niets hier dupliceren:
wijzig pluim-theme.js.

Gebruik:
    from pluim_theme import THEME, mpl_kwargs, style_axes
    ax.plot(t, lid, **mpl_kwargs("members"))
"""
from __future__ import annotations

import json
import re
from pathlib import Path

_THEME_JS = Path(__file__).resolve().with_name("pluim-theme.js")


def _load() -> dict:
    text = _THEME_JS.read_text(encoding="utf-8")
    m = re.search(r"/\*THEME-JSON-START\*/(.*?)/\*THEME-JSON-END\*/", text, re.S)
    if not m:
        raise RuntimeError(f"Geen THEME-JSON-blok in {_THEME_JS}")
    block = m.group(1)
    return json.loads(block[block.index("{"): block.rindex("}") + 1])


THEME = _load()

# matplotlib werkt in punten (1 pt = 1/72 inch); bij dpi=96 is 1 CSS-px = 0,75 pt.
PX_TO_PT = 72 / 96


def mpl_kwargs(kind: str, px_to_pt: float = PX_TO_PT) -> dict:
    """plot()-argumenten voor operational/control/members/mean/median/zeroLine."""
    s = THEME[kind]
    kw = {
        "color": s["color"],
        "linewidth": s["width"] * px_to_pt,
        "alpha": s["opacity"],
        "zorder": s["z"],
        "solid_capstyle": "butt",
        "dash_capstyle": "butt",
        "solid_joinstyle": "round",
    }
    if s.get("dash"):
        # matplotlib-dashes zijn in eenheden van de lijndikte
        w = s["width"]
        kw["dashes"] = [d / w for d in s["dash"]]
    if "label" in s:
        kw["label"] = s["label"]
    return kw


def style_axes(ax, px_to_pt: float = PX_TO_PT) -> None:
    """Witte achtergrond, rustige grijze rasterlijnen, zwarte rand."""
    g = THEME["grid"]
    ax.set_facecolor(THEME["background"])
    ax.grid(True, axis="y", color=g["horizontal"]["color"], linewidth=g["horizontal"]["width"] * px_to_pt, zorder=1)
    for side in ax.spines.values():
        side.set_color(g["border"]["color"])
        side.set_linewidth(g["border"]["width"] * px_to_pt)
    ax.tick_params(colors=THEME["typography"]["labels"])


def day_label(dt) -> str:
    """'Za 12' (dt in de tijdzone waarin de pluim wordt getekend)."""
    return f"{THEME['dayNames'][(dt.weekday() + 1) % 7]} {dt.day}"


def style_zones(ax, when) -> None:
    """Lichtblauw onder 0 °C; lichtrood boven 10 °C in het winterhalfjaar."""
    z = THEME["temperatureZones"]
    if not z.get("enabled"):
        return
    lo, hi = ax.get_ylim()
    if lo < 0:
        ax.axhspan(lo, min(0, hi), color=z["belowZero"], zorder=0, lw=0)
    if hi > 10 and when.month in z.get("aboveTenMonths", []):
        ax.axhspan(max(10, lo), hi, color=z["aboveTen"], zorder=0, lw=0)
    ax.set_ylim(lo, hi)
