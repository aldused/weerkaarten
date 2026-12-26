#!/usr/bin/env python3
"""Basiskaart voor 'Weerkaart voor socials' (socialkaart/basemap.json).

Zelfde bronnen en laagvolgorde als weerlab_basemap.js: Natural Earth 10m voor de
buurlanden, CBS-landvlak voor Nederland (kust, Waddeneilanden, Zeeuwse wateren),
IJsselmeer/Lauwersmeer als water en de provinciegrenzen. Geknipt op een vast
venster en licht vereenvoudigd (< 1 px op exportgrootte).

    python3 scripts/maak_socialkaart_basemap.py
"""
import json
import os

HIER = os.path.dirname(os.path.abspath(__file__))
WEERLAB = os.path.dirname(HIER)
BBOX = (1.9, 49.6, 9.6, 54.6)  # lon0, lat0, lon1, lat1
TOL = 0.0012                   # graden; ± 0,4 px bij 385 px/graad


def laad(naam):
    with open(os.path.join(WEERLAB, naam), encoding='utf-8') as f:
        return json.load(f)


def polygonen(fc):
    for ft in fc['features']:
        g = ft['geometry']
        if g['type'] == 'Polygon':
            yield g['coordinates']
        elif g['type'] == 'MultiPolygon':
            yield from g['coordinates']


def lijnen(fc):
    for ft in fc['features']:
        g = ft['geometry']
        if g['type'] == 'LineString':
            yield g['coordinates']
        elif g['type'] == 'MultiLineString':
            yield from g['coordinates']


def knip_ring(ring, bbox):
    """Sutherland–Hodgman tegen een rechthoek."""
    x0, y0, x1, y1 = bbox
    randen = [
        (lambda p: p[0] >= x0, lambda a, b: (x0, a[1] + (b[1] - a[1]) * (x0 - a[0]) / (b[0] - a[0]))),
        (lambda p: p[0] <= x1, lambda a, b: (x1, a[1] + (b[1] - a[1]) * (x1 - a[0]) / (b[0] - a[0]))),
        (lambda p: p[1] >= y0, lambda a, b: (a[0] + (b[0] - a[0]) * (y0 - a[1]) / (b[1] - a[1]), y0)),
        (lambda p: p[1] <= y1, lambda a, b: (a[0] + (b[0] - a[0]) * (y1 - a[1]) / (b[1] - a[1]), y1)),
    ]
    uit = [tuple(p[:2]) for p in ring]
    for binnen, snij in randen:
        if not uit:
            break
        invoer, uit = uit, []
        vorig = invoer[-1]
        for p in invoer:
            if binnen(p):
                if not binnen(vorig):
                    uit.append(snij(vorig, p))
                uit.append(p)
            elif binnen(vorig):
                uit.append(snij(vorig, p))
            vorig = p
    return uit


def dp(punten, tol):
    """Douglas–Peucker, iteratief."""
    n = len(punten)
    if n < 3:
        return list(punten)
    houd = [False] * n
    houd[0] = houd[-1] = True
    stapel = [(0, n - 1)]
    while stapel:
        a, b = stapel.pop()
        ax, ay = punten[a]
        bx, by = punten[b]
        dx, dy = bx - ax, by - ay
        lengte2 = dx * dx + dy * dy
        beste, idx = 0.0, -1
        for i in range(a + 1, b):
            px, py = punten[i]
            if lengte2 == 0:
                d = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / lengte2))
                d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if d > beste:
                beste, idx = d, i
        if idx >= 0 and beste > tol * tol:
            houd[idx] = True
            stapel += [(a, idx), (idx, b)]
    return [p for p, h in zip(punten, houd) if h]


def rond(punten):
    uit = []
    for x, y in punten:
        p = [round(x, 4), round(y, 4)]
        if not uit or uit[-1] != p:
            uit.append(p)
    return uit


def ringen(fc, knip=False, min_punten=4):
    uit = []
    for poly in polygonen(fc):
        for ring in poly:
            r = [tuple(p[:2]) for p in ring]
            if knip:
                xs = [p[0] for p in r]
                ys = [p[1] for p in r]
                if max(xs) < BBOX[0] or min(xs) > BBOX[2] or max(ys) < BBOX[1] or min(ys) > BBOX[3]:
                    continue
                r = knip_ring(r, BBOX)
            if len(r) < 3:
                continue
            if r[0] != r[-1]:
                r.append(r[0])
            r = rond(dp(r, TOL))
            if len(r) >= min_punten:
                uit.append(r)
    return uit


def main():
    buur = ringen(laad('basemap/europa_land.json'), knip=True)
    nl_vlak = ringen(laad('nl_provincies_detail.geojson'))   # wist de grove NE-kust binnen Nederland
    nl_land = ringen(laad('nl_land_detail.geojson'))
    meren = ringen(laad('nl_meren.geojson'))
    prov = []
    for lijn in lijnen(laad('basemap/nl_provinciegrenzen.json')):
        l = rond(dp([tuple(p[:2]) for p in lijn], TOL))
        if len(l) >= 2:
            prov.append(l)
    uit = {
        'bron': 'Natural Earth 10m (publiek domein) · CBS/PDOK',
        'bbox': BBOX,
        'buurland': buur, 'nl_vlak': nl_vlak, 'nl_land': nl_land, 'meren': meren, 'provinciegrenzen': prov,
    }
    doel = os.path.join(WEERLAB, 'socialkaart', 'basemap.json')
    os.makedirs(os.path.dirname(doel), exist_ok=True)
    with open(doel, 'w', encoding='utf-8') as f:
        json.dump(uit, f, separators=(',', ':'))
    tel = {k: sum(len(r) for r in v) for k, v in uit.items() if isinstance(v, list) and v and isinstance(v[0], list)}
    print(doel, os.path.getsize(doel), 'bytes', tel)


if __name__ == '__main__':
    main()
