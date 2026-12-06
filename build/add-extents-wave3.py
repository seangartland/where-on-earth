#!/usr/bin/env python3
"""Add Sean's sourced extent-expansion wave 3 records.

The source objects are deliberately listed here instead of checked-in raw data.
Run from the repository root. Existing extent ids are never replaced.
"""
import json
import math
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

EXTENTS = Path('assets/extents.json')
UA = {'User-Agent': 'where-on-earth-extents-wave3/1.0'}
TOLERANCE = 0.015
FINE_TOLERANCE = 0.002
EARTH_RADIUS_KM = 6371.0088

POLYGONS = {
    'mount-rainier': ('Mount Rainier', 'mountain', 'relation', 1399219,
                      'Mount Rainier National Park boundary, used as the enclosing mountain footprint'),
    'mount-olympus': ('Mount Olympus', 'mountain', 'way', 543114765,
                      'Olympus National Park boundary, used as the enclosing mountain footprint'),
    'mount-etna': ('Mount Etna', 'mountain', 'relation', 14398078,
                   'Etna Regional Park boundary, used as the enclosing mountain footprint'),
    'mount-ararat': ('Mount Ararat', 'mountain', 'way', 126594984,
                     'Mount Ararat National Park boundary, used as the enclosing mountain footprint'),
}

LINES = {
    'berlin-wall': ('Berlin Wall', 'relation', 6651797,
                    'Former course of the Berlin Wall as mapped in OpenStreetMap'),
}


def get(url, tries=4):
    error = None
    for attempt in range(tries):
        try:
            request = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(request, timeout=300) as response:
                return response.read()
        except Exception as exc:
            error = exc
            time.sleep(2 + attempt * 3)
    raise error


def distance_km(a, b):
    p, q = math.radians(a[1]), math.radians(b[1])
    x, y = math.radians(b[1] - a[1]), math.radians(b[0] - a[0])
    h = math.sin(x / 2) ** 2 + math.cos(p) * math.cos(q) * math.sin(y / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(min(1, h)))


def point_segment_distance(point, a, b):
    cosine = max(0.05, math.cos(math.radians(point[1])))
    x, y = a[0] * cosine, a[1]
    dx, dy = b[0] * cosine - x, b[1] - y
    u, v = point[0] * cosine - x, point[1] - y
    length_squared = dx * dx + dy * dy
    t = max(0, min(1, (u * dx + v * dy) / length_squared)) if length_squared else 0
    return distance_km(point, [(x + t * dx) / cosine, y + t * dy])


def simplify(points, tolerance):
    if len(points) < 3:
        return points
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        cosine = math.cos(math.radians((points[start][1] + points[end][1]) / 2))
        x, y = points[start][0] * cosine, points[start][1]
        dx, dy = points[end][0] * cosine - x, points[end][1] - y
        length = math.hypot(dx, dy)
        selected, maximum = -1, tolerance
        for i in range(start + 1, end):
            u, v = points[i][0] * cosine - x, points[i][1] - y
            d = abs(u * dy - v * dx) / length if length > 1e-12 else math.hypot(u, v)
            if d > maximum:
                selected, maximum = i, d
        if selected >= 0:
            keep.add(selected)
            stack.extend(((start, selected), (selected, end)))
    return [point for i, point in enumerate(points) if i in keep]


def simplify_ring(ring, tolerance):
    midpoint = len(ring) >> 1
    return simplify(ring[:midpoint + 1], tolerance)[:-1] + simplify(ring[midpoint:], tolerance)


def deviation(raw, reduced):
    cell = 0.05
    grid = {}
    for index in range(1, len(reduced)):
        a, b = reduced[index - 1], reduced[index]
        x0, x1 = sorted((math.floor(a[0] / cell), math.floor(b[0] / cell)))
        y0, y1 = sorted((math.floor(a[1] / cell), math.floor(b[1] / cell)))
        for x in range(x0 - 1, x1 + 2):
            for y in range(y0 - 1, y1 + 2):
                grid.setdefault((x, y), []).append(index)
    maximum = 0
    for index, point in enumerate(raw):
        samples = [point]
        if index + 1 < len(raw):
            samples.append([(point[0] + raw[index + 1][0]) / 2,
                            (point[1] + raw[index + 1][1]) / 2])
        for sample in samples:
            key = (math.floor(sample[0] / cell), math.floor(sample[1] / cell))
            candidates = grid.get(key) or range(1, len(reduced))
            nearest = min(point_segment_distance(sample, reduced[i - 1], reduced[i]) for i in candidates)
            maximum = max(maximum, nearest)
    return maximum


def spherical_ring_area(ring):
    total = 0
    for index, point in enumerate(ring):
        nxt = ring[(index + 1) % len(ring)]
        delta = math.radians(nxt[0] - point[0])
        if delta > math.pi:
            delta -= 2 * math.pi
        elif delta < -math.pi:
            delta += 2 * math.pi
        total += delta * (2 + math.sin(math.radians(point[1])) + math.sin(math.radians(nxt[1])))
    area = abs(total) * EARTH_RADIUS_KM ** 2 / 2
    sphere = 4 * math.pi * EARTH_RADIUS_KM ** 2
    return min(area, sphere - area)


def relation_polygons(object_id):
    # Nominatim returns the unsimplified relation geometry and is less prone
    # to truncating multi-megabyte administrative boundaries than the
    # polygons.openstreetmap.fr endpoint used by the older batch scripts.
    collection = json.loads(get('https://nominatim.openstreetmap.org/lookup?format=geojson&polygon_geojson=1'
                                f'&osm_ids=R{object_id}'))
    geometry = collection['features'][0]['geometry']
    if geometry['type'] == 'GeometryCollection':
        polygons = []
        for part in geometry['geometries']:
            polygons.extend(part['coordinates'] if part['type'] == 'MultiPolygon' else [part['coordinates']])
        return polygons
    return geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]


def osm_full(kind, object_id):
    root = ET.fromstring(get(f'https://api.openstreetmap.org/api/0.6/{kind}/{object_id}/full'))
    nodes = {node.get('id'): [float(node.get('lon')), float(node.get('lat'))]
             for node in root.iter('node')}
    ways = {way.get('id'): [nodes[node.get('ref')] for node in way.findall('nd') if node.get('ref') in nodes]
            for way in root.iter('way')}
    return root, ways


def way_polygon(object_id):
    _, ways = osm_full('way', object_id)
    ring = ways[str(object_id)]
    if ring[0] != ring[-1]:
        ring.append(ring[0])
    return [[ring]]


def process_polygons(raw_polygons):
    polygons, source_vertices, maximum = [], 0, 0
    for polygon in raw_polygons:
        rings = []
        for ring_index, ring in enumerate(polygon):
            source_vertices += len(ring)
            tolerance = TOLERANCE
            reduced = simplify_ring(ring, tolerance)
            error = deviation(ring, reduced)
            while error > 2.5 and tolerance > FINE_TOLERANCE:
                tolerance = max(FINE_TOLERANCE, tolerance / 2)
                reduced = simplify_ring(ring, tolerance)
                error = deviation(ring, reduced)
            if len(reduced) < 4:
                if ring_index == 0:
                    rings = []
                    break
                continue
            if error > 2.5:
                raise ValueError(f'deviation gate failed ({error:.3f} km)')
            maximum = max(maximum, error)
            rings.append([[round(x, 4), round(y, 4)] for x, y in reduced])
        if rings:
            polygons.append(rings)
    areas = [spherical_ring_area(polygon[0]) for polygon in polygons]
    total = sum(areas)
    if not areas or total <= 0 or min(areas) < 0.000001:
        raise ValueError('empty or degenerate polygon')
    # Drop mapped specks below one millionth of the total, matching the
    # existing sidecar's main-feature treatment and preventing slivers.
    polygons = [polygon for polygon, area in zip(polygons, areas) if area / total >= 0.000001]
    total = sum(spherical_ring_area(polygon[0]) for polygon in polygons)
    return polygons, source_vertices, sum(len(ring) for polygon in polygons for ring in polygon), maximum, total


def process_lines(kind, object_id):
    root, ways = osm_full(kind, object_id)
    if kind == 'way':
        raw = [ways[str(object_id)]]
    else:
        relation = next(item for item in root.iter('relation') if item.get('id') == str(object_id))
        refs = [member.get('ref') for member in relation.findall('member') if member.get('type') == 'way']
        raw = [ways[ref] for ref in refs if ref in ways and len(ways[ref]) >= 2]
    lines, maximum = [], 0
    for line in raw:
        reduced = simplify(line, FINE_TOLERANCE)
        error = deviation(line, reduced)
        if len(reduced) >= 2 and error <= 2.5:
            lines.append([[round(x, 4), round(y, 4)] for x, y in reduced])
            maximum = max(maximum, error)
    if not lines:
        raise ValueError('no usable line geometry')
    length = sum(distance_km(line[i - 1], line[i]) for line in lines for i in range(1, len(line)))
    return lines, sum(map(len, raw)), sum(map(len, lines)), maximum, length


def main():
    records = json.loads(EXTENTS.read_text())
    # Clean up records produced by an interrupted development run of this
    # script. None of these ids exists in the committed base.
    for draft_id in ('brittany', 'normandy', 'andalusia', 'catalonia', 'kilimanjaro',
                     'mount-kenya', 'mozambique-channel', 'mount-rainier', 'mount-olympus',
                     'mount-etna', 'mount-ararat', 'berlin-wall'):
        if draft_id in records and records[draft_id].get('sourceUrl', '').startswith('https://www.openstreetmap.org/'):
            del records[draft_id]
    collisions = (set(POLYGONS) | set(LINES)) & set(records)
    if collisions:
        raise SystemExit(f'additive-only collision: {sorted(collisions)}')
    summary = []
    for extent_id, (name, extent_class, kind, object_id, definition) in POLYGONS.items():
        raw = relation_polygons(object_id) if kind == 'relation' else way_polygon(object_id)
        polygons, source_vertices, vertices, error, area = process_polygons(raw)
        url = f'https://www.openstreetmap.org/{kind}/{object_id}'
        records[extent_id] = {
            'name': name, 'type': 'polygon', 'polygons': polygons,
            'source': f'{definition} via OpenStreetMap {kind} {object_id}', 'sourceUrl': url,
            'license': 'ODbL', 'attribution': '© OpenStreetMap contributors',
            'sourceVertices': source_vertices, 'vertices': vertices,
            'maxDeviationKm': round(error, 3),
        }
        summary.append({'id': extent_id, 'name': name, 'class': extent_class, 'definition': definition,
                        'areaKm2': round(area, 3), 'parts': len(polygons), 'source': url})
        print(extent_id, round(area, 3), 'km2', len(polygons), 'parts')
    for extent_id, (name, kind, object_id, definition) in LINES.items():
        lines, source_vertices, vertices, error, length = process_lines(kind, object_id)
        url = f'https://www.openstreetmap.org/{kind}/{object_id}'
        records[extent_id] = {
            'name': name, 'type': 'line', 'lines': lines,
            'source': f'{definition}, {kind} {object_id}', 'sourceUrl': url,
            'license': 'ODbL', 'attribution': '© OpenStreetMap contributors',
            'sourceVertices': source_vertices, 'vertices': vertices,
            'maxDeviationKm': round(error, 3), 'lengthKm': round(length, 1),
        }
        summary.append({'id': extent_id, 'name': name, 'class': 'famous line', 'definition': definition,
                        'areaKm2': None, 'parts': len(lines), 'source': url, 'lengthKm': round(length, 1)})
        print(extent_id, round(length, 1), 'km', len(lines), 'parts')
    EXTENTS.write_text(json.dumps(records, indent=2, ensure_ascii=False) + '\n')
    Path('.build-tmp').mkdir(exist_ok=True)
    Path('.build-tmp/extents4-summary.json').write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    main()
