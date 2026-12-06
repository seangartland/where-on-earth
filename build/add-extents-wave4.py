#!/usr/bin/env python3
"""Build the reproducible GADM-backed portion of extent expansion wave 4."""
import json
import math
import zipfile
from pathlib import Path

from shapely.geometry import shape, mapping
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / '.build-tmp' / 'gadm'
OUT = ROOT / 'assets' / 'extents.json'
EARTH = 6371.0088

# id, display name, country files and exact GADM level-1 NAME_1 values.
JOBS = [
    ('bavaria', 'Bavaria', ['DEU'], {'DEU': ['Bayern']}),
    ('tibet', 'Tibet Autonomous Region', ['CHN'], {'CHN': ['Xizang']}),
    ('crimea', 'Crimea', ['UKR'], {'UKR': ['Crimea', "Sevastopol'"]}),
    ('darfur', 'Darfur', ['SDN'], {'SDN': ['CentralDarfur', 'EastDarfur', 'NorthDarfur', 'SouthDarfur', 'WestDarfur']}),
    ('donbas', 'Donbas', ['UKR'], {'UKR': ["Donets'k", "Luhans'k"]}),
    ('flanders', 'Flanders', ['BEL'], {'BEL': ['Vlaanderen']}),
    ('basque-country', 'Basque Country', ['ESP'], {'ESP': ['PaísVasco']}),
    ('punjab-india', 'Punjab, India', ['IND'], {'IND': ['Punjab']}),
    ('punjab-pakistan', 'Punjab, Pakistan', ['PAK'], {'PAK': ['Punjab']}),
    ('ireland-island', 'Island of Ireland', ['IRL', 'GBR'], {'IRL': None, 'GBR': ['NorthernIreland']}),
]

def read_country(code):
    with zipfile.ZipFile(DATA / f'{code}.zip') as archive:
        return json.loads(archive.read(archive.namelist()[0]))['features']

def spherical_area(ring):
    total = 0
    for a, b in zip(ring, ring[1:] + ring[:1]):
        d = math.radians(b[0] - a[0])
        if d > math.pi: d -= 2 * math.pi
        if d < -math.pi: d += 2 * math.pi
        total += d * (2 + math.sin(math.radians(a[1])) + math.sin(math.radians(b[1])))
    area = abs(total) * EARTH ** 2 / 2
    return min(area, 4 * math.pi * EARTH ** 2 - area)

def coords_to_polygons(geometry):
    data = mapping(geometry)
    parts = data['coordinates'] if data['type'] == 'MultiPolygon' else [data['coordinates']]
    result = []
    for part in parts:
        rings = []
        for ring in part:
            points = [[round(x, 4), round(y, 4)] for x, y in ring]
            if len(points) >= 4: rings.append(points)
        if rings and spherical_area(rings[0]) > 0.001: result.append(rings)
    return result

def main():
    records = json.loads(OUT.read_text())
    summary = []
    for extent_id, name, countries, wanted in JOBS:
        if extent_id in records: raise SystemExit(f'additive-only collision: {extent_id}')
        raw = []
        for country in countries:
            for feature in read_country(country):
                if wanted[country] is None or feature['properties']['NAME_1'] in wanted[country]:
                    raw.append(shape(feature['geometry']))
        if not raw: raise SystemExit(f'{extent_id}: named GADM units not found')
        source_vertices = sum(len(list(g.exterior.coords)) for g in raw if g.geom_type == 'Polygon')
        united = unary_union(raw)
        simplified = united.simplify(0.006, preserve_topology=True)
        polygons = coords_to_polygons(simplified)
        if not polygons: raise SystemExit(f'{extent_id}: no non-degenerate geometry')
        area = sum(spherical_area(p[0]) for p in polygons)
        vertices = sum(len(r) for p in polygons for r in p)
        records[extent_id] = {
            'name': name, 'type': 'polygon', 'class': 'region', 'polygons': polygons,
            'source': 'GADM 4.1 administrative boundaries, dissolved union of the named admin-1 units',
            'sourceUrl': 'https://gadm.org/data.html', 'license': 'GADM license', 'attribution': 'GADM',
            'sourceVertices': source_vertices, 'vertices': vertices,
            'maxDeviationKm': round(united.hausdorff_distance(simplified) * 111.32, 3),
        }
        summary.append({'id': extent_id, 'name': name, 'areaKm2': round(area, 3), 'parts': len(polygons)})
    OUT.write_text(json.dumps(records, indent=2, ensure_ascii=False) + '\n')
    (ROOT / '.build-tmp' / 'wave4-summary.json').write_text(json.dumps(summary, indent=2) + '\n')
    for row in summary: print(row['id'], row['areaKm2'], 'km2', row['parts'], 'parts')

if __name__ == '__main__': main()
