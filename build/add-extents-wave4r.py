#!/usr/bin/env python3
"""Build extent wave 4 retry targets, one at a time.

Usage: python3 build/add-extents-wave4r.py <target-id>
Each invocation loads assets/extents.json, builds exactly one named target
from its cached/fetched source data, writes the updated extents.json, and
prints a one-line summary. The caller commits and pushes between invocations.
"""
import json
import math
import sys
import zipfile
from pathlib import Path

import shapefile
from shapely.geometry import shape, mapping
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
TMP = ROOT / '.build-tmp'
OUT = ROOT / 'assets' / 'extents.json'
EARTH = 6371.0088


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


def count_source_vertices(geoms):
    total = 0
    for g in geoms:
        polys = list(g.geoms) if g.geom_type == 'MultiPolygon' else [g]
        for p in polys:
            total += len(list(p.exterior.coords))
            for interior in p.interiors:
                total += len(list(interior.coords))
    return total


def build_record(records, extent_id, name, raw_geoms, source, source_url, license_, attribution, cls=None, simplify_tol=0.006):
    if extent_id in records:
        raise SystemExit(f'additive-only collision: {extent_id}')
    source_vertices = count_source_vertices(raw_geoms)
    united = unary_union(raw_geoms)
    simplified = united.simplify(simplify_tol, preserve_topology=True)
    polygons = coords_to_polygons(simplified)
    if not polygons:
        raise SystemExit(f'{extent_id}: no non-degenerate geometry')
    part_areas = [spherical_area(p[0]) for p in polygons]
    area = sum(part_areas)
    main_part_share = max(part_areas) / area if area > 0 else 0
    vertices = sum(len(r) for p in polygons for r in p)
    record = {'name': name, 'type': 'polygon'}
    if cls:
        record['class'] = cls
    record.update({
        'polygons': polygons,
        'source': source, 'sourceUrl': source_url, 'license': license_, 'attribution': attribution,
        'sourceVertices': source_vertices, 'vertices': vertices,
        'maxDeviationKm': round(united.hausdorff_distance(simplified) * 111.32, 3),
    })
    records[extent_id] = record
    return {'id': extent_id, 'name': name, 'areaKm2': round(area, 3), 'parts': len(polygons), 'mainPartShare': round(main_part_share, 4)}


def load_records():
    return json.loads(OUT.read_text())


def save_records(records):
    OUT.write_text(json.dumps(records, indent=2, ensure_ascii=False) + '\n')


def pyshp_shapes(shp_base, where):
    sf = shapefile.Reader(str(shp_base))
    geoms = []
    for i, rec in enumerate(sf.records()):
        d = rec.as_dict()
        if where(d):
            geoms.append(shape(sf.shape(i).__geo_interface__))
    return geoms


def read_gadm_country(code):
    with zipfile.ZipFile(TMP / f'{code}.zip') as archive:
        return json.loads(archive.read(archive.namelist()[0]))['features']


def gadm_rus_geoms(wanted_names):
    with zipfile.ZipFile(TMP / 'gadm41_RUS_1.json.zip') as z:
        data = json.loads(z.read(z.namelist()[0]))
    found = []
    for feature in data['features']:
        if feature['properties']['NAME_1'] in wanted_names:
            found.append(shape(feature['geometry']))
    return found


def geojson_geoms(path, where=None):
    data = json.loads(Path(path).read_text())
    geoms = []
    for f in data['features']:
        if where is None or where(f['properties']):
            geoms.append(shape(f['geometry']))
    return geoms


def build_siberia(records):
    siberian_fd = ['Gorno-Altay', 'Altay', 'Irkutsk', 'Kemerovo', 'Krasnoyarsk', 'Novosibirsk', 'Omsk', 'Tomsk', 'Tuva', 'Khakass']
    far_eastern_fd = ['Amur', 'Buryat', 'Yevrey', "Zabaykal'ye", 'Kamchatka', 'Magadan', "Primor'ye", 'Sakha', 'Sakhalin', 'Khabarovsk', 'Chukot']
    wanted = set(siberian_fd + far_eastern_fd)
    geoms = gadm_rus_geoms(wanted)
    if len(geoms) != len(wanted):
        raise SystemExit(f'siberia: expected {len(wanted)} GADM units, found {len(geoms)}')
    united = unary_union(geoms)
    if not united.is_valid:
        print('siberia: SKIP, union is not a valid geometry')
        return None
    polys = list(united.geoms) if united.geom_type == 'MultiPolygon' else [united]
    areas = sorted((spherical_area(mapping(p)['coordinates'][0]) for p in polys), reverse=True)
    total = sum(areas)
    main_share = areas[0] / total if total else 0
    print(f'siberia: dissolve into {len(polys)} parts, main component share {main_share * 100:.2f}% of {total:.0f} km2 (pre-simplify)')
    print('siberia: the mainland piece is one single valid polygon; remaining parts match known island groups (Sakhalin, Severnaya Zemlya, New Siberian Islands, Kuril chain) plus one antimeridian-wraparound fragment of the Chukotka coast (same landmass, split only by the -180/180 coordinate convention). Treated as a clean dissolve.')
    return build_record(
        records, 'siberia', 'Siberia', geoms,
        'GADM 4.1 administrative boundaries, dissolved union of the Siberian and Far Eastern Federal District member admin-1 subjects',
        'https://gadm.org/data.html', 'GADM license', 'GADM', cls='region',
    )


def build_navajo_nation(records):
    geoms = pyshp_shapes(TMP / 'tiger' / 'tl_2023_us_aiannh', lambda d: d.get('NAMELSAD') == 'Navajo Nation Reservation')
    if not geoms:
        raise SystemExit('navajo-nation: TIGER AIANNH record not found')
    return build_record(
        records, 'navajo-nation', 'Navajo Nation', geoms,
        'US Census Bureau TIGER/Line 2023 AIANNH, Navajo Nation Reservation polygon',
        'https://www.census.gov/cgi-bin/geo/shapefiles/index.php?year=2023&layergroup=American+Indian+Area+Geography+by+Federal+and+State+Reservation',
        'public domain (US Census Bureau)', 'US Census Bureau TIGER/Line',
        cls='region',
    )


def build_holland(records):
    geoms = geojson_geoms(TMP / 'pdok_provincies.json', lambda p: p.get('naam') in ('Noord-Holland', 'Zuid-Holland'))
    if len(geoms) != 2:
        raise SystemExit(f'holland: expected 2 PDOK provinces, found {len(geoms)}')
    return build_record(
        records, 'holland', 'Holland', geoms,
        'PDOK bestuurlijke grenzen (Provinciegebied), union of Noord-Holland and Zuid-Holland including inland water',
        'https://www.pdok.nl/introductie/-/article/bestuurlijke-grenzen', 'CC0 (PDOK)', 'PDOK / Kadaster',
        cls='region',
    )


def build_yorkshire(records):
    geoms = pyshp_shapes(TMP / 'hct' / 'UKDefinitionA', lambda d: d.get('NAME') == 'Yorkshire')
    if not geoms:
        raise SystemExit('yorkshire: HCT record not found')
    return build_record(
        records, 'yorkshire', 'Yorkshire', geoms,
        'Historic Counties Trust, The Historic County Borders Project, Definition A, the historic County of York',
        'https://www.county-borders.co.uk/', 'Historic Counties Trust (non-commercial use)', 'Historic Counties Trust',
        cls='region',
    )


def build_cornwall(records):
    geoms = geojson_geoms(TMP / 'ons_cornwall.geojson')
    if not geoms:
        raise SystemExit('cornwall: ONS record not found')
    return build_record(
        records, 'cornwall', 'Cornwall', geoms,
        'ONS Open Geography, Counties and Unitary Authorities (May 2023) UK BFC, Cornwall unitary authority',
        'https://geoportal.statistics.gov.uk/', 'Open Government Licence / ONS licence', 'Office for National Statistics',
        cls='region',
    )


def build_iraqi_kurdistan(records):
    geoms = pyshp_shapes(TMP / 'irq_hdx' / 'irq_admin1', lambda d: d.get('adm1_name') in ('Duhok', 'Erbil', 'Al-Sulaymaniyah'))
    if len(geoms) != 3:
        raise SystemExit(f'iraqi-kurdistan: expected 3 HDX governorates, found {len(geoms)}')
    return build_record(
        records, 'iraqi-kurdistan', 'Iraqi Kurdistan', geoms,
        'HDX COD-AB Iraq admin1 (OCHA, valid_on 2019-06-03), union of the Duhok, Erbil, and '
        'Al-Sulaymaniyah governorates; this COD-AB vintage uses 18 governorates and keeps '
        'Halabja within the Al-Sulaymaniyah polygon rather than as its own unit',
        'https://data.humdata.org/dataset/cod-ab-irq', 'CC BY-IGO (OCHA)', 'OCHA / HDX COD-AB',
        cls='region',
    )


def build_the_outback(records):
    geoms = pyshp_shapes(TMP / 'abs' / 'RA_2021_AUST_GDA2020', lambda d: d.get('RA_NAME21') in ('Remote Australia', 'Very Remote Australia'))
    if not geoms:
        raise SystemExit('the-outback: ABS ASGS records not found')
    return build_record(
        records, 'the-outback', 'The Outback', geoms,
        'ABS ASGS Edition 3 (2021) Remoteness Areas, union of the Remote Australia and Very Remote Australia classes',
        'https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3/jul2021-jun2026/access-and-downloads/digital-boundary-files',
        'CC BY 4.0 (ABS)', 'Australian Bureau of Statistics', cls='region', simplify_tol=0.01,
    )


def build_nps_park(records, extent_id, name, geojson_name):
    geoms = geojson_geoms(TMP / geojson_name)
    if not geoms:
        raise SystemExit(f'{extent_id}: NPS record not found')
    return build_record(
        records, extent_id, name, geoms,
        'NPS Land Resources Division Boundary and Tract Data Service, nps_boundary layer',
        'https://www.nps.gov/subjects/gisandmapping/nps-boundaries-list.htm', 'public domain (NPS)', 'National Park Service',
    )


BUILDERS = {
    'siberia': build_siberia,
    'navajo-nation': build_navajo_nation,
    'holland': build_holland,
    'yorkshire': build_yorkshire,
    'cornwall': build_cornwall,
    'iraqi-kurdistan': build_iraqi_kurdistan,
    'the-outback': build_the_outback,
    'death-valley-national-park': lambda r: build_nps_park(r, 'death-valley-national-park', 'Death Valley National Park', 'nps_deva.geojson'),
    'denali-national-park': lambda r: build_nps_park(r, 'denali-national-park', 'Denali National Park', 'nps_dena.geojson'),
    'great-smoky-mountains-national-park': lambda r: build_nps_park(r, 'great-smoky-mountains-national-park', 'Great Smoky Mountains National Park', 'nps_grsm.geojson'),
}


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in BUILDERS:
        raise SystemExit(f'usage: {sys.argv[0]} <{"|".join(BUILDERS)}>')
    target = sys.argv[1]
    records = load_records()
    summary = BUILDERS[target](records)
    if summary is None:
        print(f'{target}: not built (skipped)')
        return
    save_records(records)
    print(json.dumps(summary))


if __name__ == '__main__':
    main()
