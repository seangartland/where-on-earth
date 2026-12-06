#!/usr/bin/env python3
"""Build extent expansion wave 1b without modifying prior extent records.

Requires shapely and requests. Named landforms are resolved to their mapped
OpenStreetMap multipolygons. Peninsulas and deltas are the explicitly allowed
constructed class: Natural Earth 1:10m land clipped to the documented bounds
below. The output geometry is simplified to 0.015 degrees and rounded to four
decimal places, matching build/make-extents.mjs.
"""
import json, math, time
from pathlib import Path
import requests
from shapely.geometry import box, shape, mapping, Polygon, MultiPolygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets/extents.json'
CACHE = ROOT / 'build/extent-sources-wave1b'
CACHE.mkdir(exist_ok=True)
UA = {'User-Agent': 'World-of-Exploration extent builder (local data build)'}
NE_LAND_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_land.geojson'
OSM_URL = 'https://nominatim.openstreetmap.org/search'

# id: (display name, query). These are named coastline, ecological-region,
# ice, and protected-area polygons. Nominatim is only the discovery endpoint;
# each saved record reports the actual OSM object id used.
NAMED = {
 'sumatra':('Sumatra','Sumatra island Indonesia'), 'sulawesi':('Sulawesi','Sulawesi island Indonesia'),
 'luzon':('Luzon','Luzon island Philippines'), 'mindanao':('Mindanao','Mindanao island Philippines'),
 'hokkaido':('Hokkaido','Hokkaido island Japan'), 'honshu':('Honshu','Honshu island Japan'),
 'kyushu':('Kyushu','Kyushu island Japan'), 'taiwan':('Taiwan','Taiwan island'), 'hainan':('Hainan','Hainan island China'),
 'sri-lanka':('Sri Lanka','Sri Lanka island'), 'sakhalin':('Sakhalin','Sakhalin island Russia'),
 'tierra-del-fuego':('Tierra del Fuego','Isla Grande de Tierra del Fuego'), 'newfoundland':('Newfoundland','Newfoundland island Canada'),
 'vancouver-island':('Vancouver Island','Vancouver Island Canada'), 'baffin-island':('Baffin Island','Baffin Island Canada'),
 'victoria-island':('Victoria Island','Victoria Island Nunavut Canada'), 'ellesmere-island':('Ellesmere Island','Ellesmere Island Canada'),
 'banks-island':('Banks Island','Banks Island Northwest Territories'), 'tasmania':('Tasmania','Tasmania island Australia'),
 'south-island':('South Island','South Island New Zealand'), 'north-island':('North Island','North Island New Zealand'),
 'timor':('Timor','Timor island'), 'palawan':('Palawan','Palawan island Philippines'), 'jeju':('Jeju','Jeju island South Korea'),
 'isle-of-man':('Isle of Man','Isle of Man island'), 'mauritius':('Mauritius','Mauritius island'), 'reunion':('Réunion','Réunion island'),
 'novaya-zemlya':('Novaya Zemlya','Novaya Zemlya archipelago Russia'), 'wrangel-island':('Wrangel Island','Wrangel Island Russia'),
 'easter-island':('Easter Island','Easter Island Chile'),
 'galapagos-islands':('Galápagos Islands','Galápagos Islands Ecuador'), 'maldives':('Maldives','Maldives archipelago'),
 'bahamas':('Bahamas','The Bahamas archipelago'), 'faroe-islands':('Faroe Islands','Faroe Islands'), 'fiji-islands':('Fiji Islands','Fiji archipelago'),
 'seychelles':('Seychelles','Seychelles archipelago'), 'aleutian-islands':('Aleutian Islands','Aleutian Islands Alaska'),
 'lofoten':('Lofoten','Lofoten archipelago Norway'), 'orkney-islands':('Orkney Islands','Orkney Islands Scotland'),
 'hebrides':('Hebrides','Hebrides Scotland'), 'channel-islands':('Channel Islands','Channel Islands archipelago'),
 'andaman-islands':('Andaman Islands','Andaman Islands India'), 'comoros':('Comoros','Comoros archipelago'),
 'gobi-desert':('Gobi Desert','Gobi Desert'), 'sonoran-desert':('Sonoran Desert','Sonoran Desert'),
 'thar-desert':('Thar Desert','Thar Desert'), 'great-victoria-desert':('Great Victoria Desert','Great Victoria Desert Australia'),
 'patagonian-desert':('Patagonian Desert','Patagonian Desert'), 'simpson-desert':('Simpson Desert','Simpson Desert Australia'),
 'amazon-rainforest':('Amazon Rainforest','Amazon rainforest'), 'congo-basin':('Congo Basin','Congo Basin'), 'patagonia':('Patagonia','Patagonia region'),
 'pantanal':('Pantanal','Pantanal'), 'everglades':('Everglades','Everglades Florida'), 'sundarbans':('Sundarbans','Sundarbans'),
 'cerrado':('Cerrado','Cerrado Brazil'), 'danakil-depression':('Danakil Depression','Danakil Depression'),
 'greenland-ice-sheet':('Greenland Ice Sheet','Greenland ice sheet'), 'ross-ice-shelf':('Ross Ice Shelf','Ross Ice Shelf Antarctica'),
 'vatnajokull':('Vatnajökull','Vatnajökull glacier Iceland'), 'southern-patagonian-ice-field':('Southern Patagonian Ice Field','Southern Patagonian Ice Field'),
 'aral-sea':('Aral Sea','Aral Sea'), 'milford-sound':('Milford Sound','Milford Sound New Zealand'), 'scoresby-sound':('Scoresby Sound','Scoresby Sound Greenland'),
 'yosemite-national-park':('Yosemite National Park','Yosemite National Park'), 'zion-national-park':('Zion National Park','Zion National Park'),
 'banff-national-park':('Banff National Park','Banff National Park'), 'torres-del-paine':('Torres del Paine','Torres del Paine National Park'),
 'fiordland-national-park':('Fiordland National Park','Fiordland National Park'), 'ngorongoro':('Ngorongoro','Ngorongoro Conservation Area'),
 'etosha-national-park':('Etosha National Park','Etosha National Park'),
}

# Bounds are west, south, east, north. The definition is the NE land inside
# the stated geographic gates. These intentionally follow coasts and use a
# straight inland gate, the Drake Passage explicit-override precedent.
CLIPS = {
 'baja-california-peninsula':('Baja California Peninsula',[-117.2,22.8,-109.2,32.0],'land south of the US-Mexico border and west of the Gulf of California'),
 'kamchatka-peninsula':('Kamchatka Peninsula',[155.5,50.7,164.8,61.0],'land south of 61 N between the Sea of Okhotsk and Pacific'),
 'korean-peninsula':('Korean Peninsula',[124.0,33.0,131.2,43.2],'land south of the Yalu-Tumen gate at 43.2 N'),
 'arabian-peninsula':('Arabian Peninsula',[34.3,12.0,60.0,32.2],'land south of the Sinai-Mesopotamia gate at 32.2 N'),
 'iberian-peninsula':('Iberian Peninsula',[-9.7,35.7,3.4,43.8],'land south of the Pyrenees gate at 43.8 N'),
 'yucatan-peninsula':('Yucatán Peninsula',[-91.7,17.3,-86.6,21.7],'land north of the 17.3 N isthmus gate'),
 'florida-peninsula':('Florida Peninsula',[-83.7,24.3,-79.7,30.8],'land south of the 30.8 N panhandle gate'),
 'sinai-peninsula':('Sinai Peninsula',[32.0,27.6,35.0,31.4],'land between the Suez and Gulf of Aqaba, south of 31.4 N'),
 'malay-peninsula':('Malay Peninsula',[98.0,1.0,104.8,13.7],'land south of the Kra isthmus gate at 13.7 N'),
 'scandinavian-peninsula':('Scandinavian Peninsula',[4.0,55.0,32.0,71.5],'Norway-Sweden mainland north of the Baltic-Danish gate'),
 'kola-peninsula':('Kola Peninsula',[30.0,66.0,41.5,70.0],'land north and east of the White Sea gate'),
 'taymyr-peninsula':('Taymyr Peninsula',[75.0,69.0,114.0,78.0],'land north of the 69 N inland gate'),
 'alaska-peninsula':('Alaska Peninsula',[-163.8,54.5,-153.0,59.5],'land southwest of the 59.5 N Lake Iliamna gate'),
 'jutland-peninsula':('Jutland Peninsula',[8.0,54.4,10.9,57.8],'land north of the Eider-Schleswig gate at 54.4 N'),
 'cape-york-peninsula':('Cape York Peninsula',[140.8,-16.5,145.6,-10.5],'land north of the 16.5 S inland gate'),
 'antarctic-peninsula':('Antarctic Peninsula',[-80.0,-75.5,-52.0,-60.0],'Antarctic land north of the 75.5 S base gate'),
 'nile-delta':('Nile Delta',[29.7,30.0,32.6,31.7],'Mediterranean coastal plain from Alexandria to Port Said, south to 30 N'),
 'mississippi-delta':('Mississippi Delta',[-91.8,28.7,-88.6,30.8],'Louisiana deltaic plain south of 30.8 N'),
 'mekong-delta':('Mekong Delta',[104.3,8.3,106.9,11.2],'Mekong distributary plain south of 11.2 N'),
 'ganges-delta':('Ganges Delta',[87.8,21.3,91.9,24.2],'Ganges-Brahmaputra delta plain south of 24.2 N'),
 'irrawaddy-delta':('Irrawaddy Delta',[94.0,15.5,96.8,18.2],'Irrawaddy distributary plain south of 18.2 N'),
 'niger-delta':('Niger Delta',[4.4,3.9,7.8,6.5],'Niger distributary coastal plain south of 6.5 N'),
 'orinoco-delta':('Orinoco Delta',[-62.8,7.5,-59.5,10.3],'Orinoco distributary plain east of 62.8 W'),
 'volga-delta':('Volga Delta',[45.2,45.0,49.5,48.1],'Volga distributary plain south of 48.1 N'),
 'lena-delta':('Lena Delta',[122.0,71.0,130.5,74.0],'Lena distributary plain north of 71 N'),
}

# Non-rectangular inland gates prevent a bounding box from admitting an
# adjacent continent or large offshore island. Coordinates proceed around a
# deliberately generous sea side; the resulting boundary still comes from NE
# wherever it meets land, with only the named inland gate constructed.
MASKS = {
 'baja-california-peninsula':[(-117.2,32.0),(-114.7,32.0),(-109.2,23.0),(-110.5,22.8),(-115.0,28.0)],
 'korean-peninsula':[(124.0,33.0),(131.2,33.0),(131.0,42.4),(128.0,43.2),(124.0,40.0)],
 'arabian-peninsula':[(34.8,29.5),(36.2,32.2),(48.5,32.2),(60.0,25.0),(58.0,12.0),(42.0,12.0)],
 'iberian-peninsula':[(-9.7,35.7),(3.4,35.7),(3.4,42.5),(-1.8,43.8),(-9.7,43.8)],
 'malay-peninsula':[(98.0,13.7),(101.0,13.7),(104.8,1.0),(100.0,1.0),(98.0,6.0)],
 'scandinavian-peninsula':[(4.0,55.0),(12.0,55.0),(12.0,58.0),(24.0,65.0),(32.0,69.0),(32.0,71.5),(4.0,71.5)],
 'taymyr-peninsula':[(75.0,69.0),(90.0,69.0),(101.0,73.0),(114.0,73.0),(114.0,78.0),(75.0,78.0)],
}

def polygonal(g):
    if g.is_empty: return None
    parts=[]
    if isinstance(g, Polygon): parts=[g]
    elif isinstance(g, MultiPolygon): parts=list(g.geoms)
    elif hasattr(g,'geoms'):
        parts=[p for x in g.geoms for p in ([x] if isinstance(x,Polygon) else list(x.geoms) if isinstance(x,MultiPolygon) else [])]
    parts=[p for p in parts if p.area > 1e-6]
    return MultiPolygon(parts) if parts else None

def rings(g, tolerance=.015):
    # Match the existing builder's plain Douglas-Peucker simplification.
    g=polygonal(g.simplify(tolerance, preserve_topology=False))
    if not g: return []
    out=[]
    for p in g.geoms:
        rs=[list(p.exterior.coords),*[list(x.coords) for x in p.interiors]]
        out.append([[[round(a,4),round(b,4)] for a,b in r] for r in rs])
    return out

def fetch_json(url, params=None):
    r=requests.get(url,params=params,headers=UA,timeout=180); r.raise_for_status(); return r.json()

def named_geometry(key, query):
    f=CACHE/f'{key}-osm.json'
    if f.exists(): data=json.loads(f.read_text())
    else:
        data=fetch_json(OSM_URL,{'format':'jsonv2','polygon_geojson':1,'polygon_threshold':0,'limit':8,'q':query})
        f.write_text(json.dumps(data)); time.sleep(1.05)
    for hit in data:
        geo=hit.get('geojson')
        if geo and geo.get('type') in ('Polygon','MultiPolygon'):
            return shape(geo), hit
    return None, None

def main():
    existing=json.loads(OUT.read_text()); additions={}; skipped=[]; meta={}
    # Make reruns idempotent while retaining the immutable pre-wave records.
    for key in set(NAMED) | set(CLIPS): existing.pop(key, None)
    named_keys=list(NAMED)
    for key,(name,query) in NAMED.items():
        if key in existing: skipped.append((key,'collision with an existing extent id')); continue
        g,hit=named_geometry(key,query)
        if not g:
            skipped.append((key,f'OpenStreetMap Nominatim query {query!r} returned no polygon boundary')); continue
        ps=rings(g, .035 if key == 'greenland-ice-sheet' else .015)
        if not ps: skipped.append((key,'mapped boundary became empty after polygon validation')); continue
        oid=f"{hit['osm_type']}/{hit['osm_id']}"
        additions[key]={'name':name,'type':'polygon','polygons':ps,'source':f'OpenStreetMap named boundary for {name} ({oid})','sourceUrl':f"https://www.openstreetmap.org/{oid}",'license':'ODbL','attribution':'© OpenStreetMap contributors','sourceVertices':sum(len(r) for p in ps for r in p),'vertices':sum(len(r) for p in ps for r in p)}
        index=named_keys.index(key)
        cls='single island' if index < 30 else 'island group' if index < 43 else 'desert or land region' if index < 57 else 'ice' if index < 61 else 'remaining wave-1 candidate'
        meta[key]={'name':name,'class':cls,'definition':f'OpenStreetMap {oid}'}
    land_file=CACHE/'ne_10m_land.geojson'
    if not land_file.exists(): land_file.write_bytes(requests.get(NE_LAND_URL,headers=UA,timeout=180).content)
    land=unary_union([shape(f['geometry']) for f in json.loads(land_file.read_text())['features']])
    for key,(name,bounds,definition) in CLIPS.items():
        if key in existing: skipped.append((key,'collision with an existing extent id')); continue
        mask=Polygon(MASKS[key]) if key in MASKS else box(*bounds)
        g=polygonal(land.intersection(mask))
        if not g: skipped.append((key,'Natural Earth land clip produced no polygon')); continue
        # Remove tiny unrelated islands under 0.2% of the largest component.
        largest=max(x.area for x in g.geoms); g=MultiPolygon([x for x in g.geoms if x.area >= largest*.002])
        ps=rings(g)
        additions[key]={'name':name,'type':'polygon','polygons':ps,'source':f'Natural Earth 1:10m land, constructed definition: {definition}','sourceUrl':NE_LAND_URL,'license':'Public domain','attribution':'Natural Earth','sourceVertices':sum(len(r) for p in ps for r in p),'vertices':sum(len(r) for p in ps for r in p)}
        meta[key]={'name':name,'class':'delta' if key.endswith('-delta') else 'peninsula','definition':definition}
    OUT.write_text(json.dumps({**existing,**additions},indent=2,ensure_ascii=False)+'\n')
    (CACHE/'build-meta.json').write_text(json.dumps({'added':meta,'skipped':skipped},indent=2,ensure_ascii=False))
    print(f'Added {len(additions)} extents; skipped {len(skipped)}')

if __name__=='__main__': main()
