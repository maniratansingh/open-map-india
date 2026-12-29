#!/usr/bin/env python3
"""
OpenMapIndia — Uttar Pradesh extractor.

Reads a fresh Geofabrik India OSM PBF and produces a compact intermediate
pickle (data/up_extract.pkl.gz) with:

  * state + district boundary polygons (assembled from OSM admin relations)
  * settlements (place = city/town/village/hamlet/isolated_dwelling)
  * mapped health facilities (nodes + way areas; hospitals, clinics, doctors,
    health posts, health centres, generic healthcare)
  * arterial roads (motorway / trunk / primary / secondary)

Nothing here invents routes or distances — that happens in build_up.py.
"""
from __future__ import annotations

import gzip
import os
import pickle
import re
import sys
import time
from pathlib import Path

import osmium
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.ops import linemerge, polygonize, unary_union

ROOT = Path(__file__).resolve().parents[1]
PBF = Path(os.environ.get("OMI_PBF", ROOT / "india_tiles" / "india.osm.pbf"))
OUT = ROOT / "data" / "up_extract.pkl.gz"

STATE_NAME = "Uttar Pradesh"
STATE_ISO = "IN-UP"
# Generous bounding box around Uttar Pradesh used to pre-filter features.
UP_BBOX = (76.5, 23.5, 85.0, 31.0)  # lon_min, lat_min, lon_max, lat_max

SETTLEMENT_TYPES = ("city", "town", "village", "hamlet", "isolated_dwelling")
ROAD_GRADES = ("motorway", "trunk", "primary", "secondary")

HEALTH_RANK = {
    "hospital": 6,
    "clinic": 5,
    "health_centre": 4,
    "doctor": 3,
    "health_post": 2,
    "health_facility": 1,
}


def classify_health(tags) -> str | None:
    a = tags.get("amenity")
    h = tags.get("healthcare")
    if a == "hospital" or h == "hospital":
        return "hospital"
    if a == "clinic" or h == "clinic":
        return "clinic"
    if a == "doctors" or h in ("doctor", "doctors"):
        return "doctor"
    if a == "health_post" or h == "health_post":
        return "health_post"
    if h in ("centre", "health_centre", "health_center"):
        return "health_centre"
    if h == "yes" or a in ("hospital", "clinic", "doctors", "health_post"):
        return "health_facility"
    return None


def slugify(text: str) -> str:
    text = str(text).strip().lower()
    text = text.replace("&", " and ")
    text = re.sub(r"[^\w\s-]", "", text)
    return re.sub(r"[-\s]+", "_", text).strip("_")


def in_bbox(lat, lon):
    return (
        UP_BBOX[1] <= lat <= UP_BBOX[3]
        and UP_BBOX[0] <= lon <= UP_BBOX[2]
    )


class RelationScan(osmium.SimpleHandler):
    """Fast pre-pass: find the UP state relation and every district relation."""

    def __init__(self):
        super().__init__()
        self.state_rels = []
        self.district_rels = []

    def relation(self, r):
        tags = r.tags
        if tags.get("boundary") != "administrative" or tags.get("type", "boundary") != "boundary":
            return
        level = tags.get("admin_level")
        if level == "4":
            name = tags.get("name") or ""
            name_en = tags.get("name:en") or ""
            iso = tags.get("ISO3166-2") or ""
            if iso == STATE_ISO or name_en == STATE_NAME or name == STATE_NAME:
                self.state_rels.append(
                    {
                        "id": r.id,
                        "tags": {
                            k: tags.get(k)
                            for k in ("name", "name:en", "ISO3166-2", "ref", "wikidata")
                        },
                        "members": [
                            (m.type, m.ref, m.role) for m in r.members
                        ],
                    }
                )
        elif level == "5":
            name = tags.get("name") or tags.get("name:en")
            if not name:
                return
            self.district_rels.append(
                {
                    "id": r.id,
                    "tags": {
                        k: tags.get(k)
                        for k in (
                            "name",
                            "name:en",
                            "ref:LGD:district",
                            "wikidata",
                            "wikipedia",
                            "official_name",
                        )
                    },
                    "members": [
                        (m.type, m.ref, m.role) for m in r.members
                    ],
                }
            )


def stitch_rings(raw_lines):
    """Stitch way coordinate sequences into closed rings (manual graph walk)."""
    from collections import defaultdict

    segs = [list(c) for c in raw_lines if len(c) >= 2]
    key = lambda p: (round(p[0], 6), round(p[1], 6))
    ends = defaultdict(list)
    for i, s in enumerate(segs):
        ends[key(s[0])].append((i, 0))
        ends[key(s[-1])].append((i, 1))
    used = [False] * len(segs)
    rings = []
    open_chains = 0
    for i, s in enumerate(segs):
        if used[i]:
            continue
        used[i] = True
        ring = list(s)
        while True:
            start_k, end_k = key(ring[0]), key(ring[-1])
            if end_k == start_k and len(ring) >= 4:
                rings.append(ring)
                break
            nxt = None
            for j, end in ends.get(end_k, []):
                if not used[j]:
                    nxt = (j, end)
                    break
            if nxt is None:
                open_chains += 1
                break
            j, end = nxt
            used[j] = True
            coords = segs[j]
            ring.extend(coords[1:] if end == 0 else list(reversed(coords))[1:])
    return rings, open_chains


def rings_to_geom(rings):
    from shapely.geometry import Polygon

    polys = []
    for ring in rings:
        try:
            p = Polygon(ring)
        except Exception:
            continue
        if not p.is_valid:
            p = p.buffer(0)
        if not p.is_empty and p.area > 0:
            polys.append(p)
    if not polys:
        return None
    return unary_union(polys)


def build_polygon(role_ways, way_coords, debug=False):
    """Stitch member ways (outer/inner) into a single shapely geometry."""
    outer_lines = [way_coords[w] for w in role_ways["outer"] if w in way_coords and len(way_coords[w]) >= 2]
    inner_lines = [way_coords[w] for w in role_ways["inner"] if w in way_coords and len(way_coords[w]) >= 2]
    outer_rings, outer_open = stitch_rings(outer_lines)
    if debug:
        print(f"      DEBUG outer lines={len(outer_lines)} rings={len(outer_rings)} open_chains={outer_open}", flush=True)
    outer = rings_to_geom(outer_rings)
    if outer is None or outer.is_empty:
        return None
    if inner_lines:
        inner_rings, _ = stitch_rings(inner_lines)
        inner = rings_to_geom(inner_rings)
        if inner is not None and not inner.is_empty:
            outer = outer.difference(inner)
    if outer is None or outer.is_empty:
        return None
    return outer


class DataPass(osmium.SimpleHandler):
    def __init__(self, boundary_way_ids):
        super().__init__()
        self.boundary_way_ids = boundary_way_ids
        self.way_coords = {}
        self.settlements = []
        self.health_nodes = []
        self.health_areas = []
        self.roads = []
        self.nodes_seen = 0
        self.ways_seen = 0
        self._last = time.time()

    # ---- nodes ----
    def node(self, n):
        tags = n.tags
        if not tags:
            return
        self.nodes_seen += 1
        if self.nodes_seen % 5_000_000 == 0:
            print(f"      ... {self.nodes_seen:,} tagged nodes scanned", flush=True)
        if "place" in tags:
            ptype = tags["place"]
            if ptype in SETTLEMENT_TYPES:
                loc = n.location
                if loc.valid() and in_bbox(loc.lat, loc.lon):
                    # Keep unnamed place nodes too: in Uttar Pradesh thousands of
                    # mapped village/hamlet points carry no name tag. They are
                    # valuable for spatial analytics even though they cannot be
                    # searched by name.
                    name = (
                        tags.get("name")
                        or tags.get("name:en")
                        or tags.get("name:hi")
                        or ""
                    )
                    self.settlements.append(
                        {
                            "id": n.id,
                            "name": name,
                            "type": ptype,
                            "lat": round(loc.lat, 6),
                            "lon": round(loc.lon, 6),
                        }
                    )
        htype = classify_health(tags)
        if htype:
            loc = n.location
            if loc.valid() and in_bbox(loc.lat, loc.lon):
                self.health_nodes.append(
                    {
                        "osm": f"node/{n.id}",
                        "name": tags.get("name") or tags.get("name:en") or "",
                        "type": htype,
                        "lat": round(loc.lat, 6),
                        "lon": round(loc.lon, 6),
                    }
                )

    # ---- ways ----
    def way(self, w):
        tags = w.tags
        wid = w.id
        # Boundary ways often carry no tags at all — check membership before
        # skipping untagged ways.
        collect_coords = wid in self.boundary_way_ids
        htype = classify_health(tags) if tags else None
        road_grade = tags.get("highway") if tags else None
        is_road = road_grade in ROAD_GRADES
        if not (collect_coords or htype or is_road):
            return
        self.ways_seen += 1

        coords = []
        for nd in w.nodes:
            loc = nd.location
            if loc.valid():
                coords.append((round(loc.lon, 6), round(loc.lat, 6)))

        if collect_coords and len(coords) >= 2:
            self.way_coords[wid] = coords

        if htype and coords:
            # representative point of the facility area
            lat = sum(c[1] for c in coords) / len(coords)
            lon = sum(c[0] for c in coords) / len(coords)
            if in_bbox(lat, lon):
                name = tags.get("name") or tags.get("name:en") or ""
                if len(coords) >= 4 and coords[0] == coords[-1]:
                    try:
                        c = Polygon(coords).centroid
                        if c and not c.is_empty:
                            lat, lon = c.y, c.x
                    except Exception:
                        pass
                self.health_areas.append(
                    {
                        "osm": f"way/{wid}",
                        "name": name,
                        "type": htype,
                        "lat": round(lat, 6),
                        "lon": round(lon, 6),
                    }
                )

        if is_road and len(coords) >= 2:
            if any(in_bbox(lat, lon) for lon, lat in coords):
                self.roads.append(
                    {
                        "id": wid,
                        "ref": tags.get("ref") or "",
                        "name": tags.get("name") or tags.get("name:en") or "",
                        "grade": road_grade,
                        "coords": [(lat, lon) for lon, lat in coords],
                    }
                )


def main():
    if not PBF.exists():
        sys.exit(f"PBF not found: {PBF}")

    t0 = time.time()
    print(f"[1/3] Scanning relations in {PBF} ...", flush=True)
    rs = RelationScan()
    rs.apply_file(str(PBF))
    state_rel = None
    for r in rs.state_rels:
        if r["tags"].get("ISO3166-2") == STATE_ISO:
            state_rel = r
    if state_rel is None and rs.state_rels:
        state_rel = rs.state_rels[0]
    if state_rel is None:
        sys.exit("Could not find Uttar Pradesh state relation (admin_level=4).")
    print(
        f"      found state rel {state_rel['id']} ({state_rel['tags'].get('name')}); "
        f"{len(rs.district_rels)} district relations in India",
        flush=True,
    )

    boundary_way_ids = set()
    for mtype, ref, role in state_rel["members"]:
        if mtype == "w" and role in ("outer", "inner"):
            boundary_way_ids.add(ref)
    for rel in rs.district_rels:
        for mtype, ref, role in rel["members"]:
            if mtype == "w" and role in ("outer", "inner"):
                boundary_way_ids.add(ref)

    pass_cache = ROOT / "data" / "up_pass.pkl.gz"
    if pass_cache.exists() and not os.environ.get("OMI_FORCE_PASS"):
        print(f"[2/3] Reusing cached OSM pass {pass_cache} ...", flush=True)
        with gzip.open(pass_cache, "rb") as f:
            cached = pickle.load(f)
        dp = DataPass(set())
        dp.settlements = cached["settlements"]
        dp.health_nodes = cached["health_nodes"]
        dp.health_areas = cached["health_areas"]
        dp.roads = cached["roads"]
        dp.way_coords = cached["way_coords"]
    else:
        print(f"[2/3] Extracting data + {len(boundary_way_ids):,} boundary ways (locations on) ...", flush=True)
        dp = DataPass(boundary_way_ids)
        dp.apply_file(str(PBF), locations=True)
        with gzip.open(pass_cache, "wb", compresslevel=1) as f:
            pickle.dump(
                {
                    "settlements": dp.settlements,
                    "health_nodes": dp.health_nodes,
                    "health_areas": dp.health_areas,
                    "roads": dp.roads,
                    "way_coords": dp.way_coords,
                },
                f,
                protocol=pickle.HIGHEST_PROTOCOL,
            )
    print(
        f"      settlements={len(dp.settlements):,} health_nodes={len(dp.health_nodes):,} "
        f"health_areas={len(dp.health_areas):,} roads={len(dp.roads):,} boundary_ways={len(dp.way_coords):,}",
        flush=True,
    )

    print("[3/3] Assembling boundary polygons ...", flush=True)

    def assemble(rel, debug=False):
        roles = {"outer": [], "inner": []}
        for mtype, ref, role in rel["members"]:
            if mtype == "w" and role in roles:
                roles[role].append(ref)
        if debug:
            present = [w for w in roles["outer"] if w in dp.way_coords]
            missing = [w for w in roles["outer"] if w not in dp.way_coords]
            print(f"      DEBUG state outer ways: {len(roles['outer'])}, present={len(present)}, missing={len(missing)} {missing[:5]}", flush=True)
            lines = [LineString(dp.way_coords[w]) for w in present if len(dp.way_coords[w]) >= 2]
            merged = linemerge(MultiLineString(lines)) if len(lines) > 1 else lines[0]
            print(f"      DEBUG merged: {merged.geom_type}", flush=True)
            parts = list(merged.geoms) if hasattr(merged, "geoms") else [merged]
            closed = [p for p in parts if p.is_ring or (p.coords[0] == p.coords[-1])]
            print(f"      DEBUG after linemerge: {len(parts)} lines, closed={len(closed)}, lengths={sorted((round(p.length,2) for p in parts), reverse=True)[:5]}", flush=True)
            polys = list(polygonize(merged))
            print(f"      DEBUG polygonize: {len(polys)} polys, area={sum(p.area for p in polys):.3f}", flush=True)
        return build_polygon(roles, dp.way_coords)

    state_geom = assemble(state_rel, debug=True)
    if state_geom is None or state_geom.is_empty:
        sys.exit("Failed to assemble Uttar Pradesh state polygon from OSM boundary ways.")
    if not state_geom.is_valid:
        state_geom = state_geom.buffer(0)
    print(f"      state polygon: {state_geom.geom_type}, bounds={tuple(round(b, 3) for b in state_geom.bounds)}", flush=True)

    up_buffer = state_geom.buffer(0.01)
    districts = []
    for rel in rs.district_rels:
        geom = assemble(rel)
        if geom is None or geom.is_empty:
            continue
        if not geom.is_valid:
            geom = geom.buffer(0)
        if geom.is_empty:
            continue
        rp = geom.representative_point()
        if not up_buffer.contains(rp):
            continue
        name = rel["tags"].get("name:en") or rel["tags"].get("name")
        name = re.sub(r"\s+District$", "", str(name)).strip()
        districts.append(
            {
                "osm": f"relation/{rel['id']}",
                "name": name,
                "slug": slugify(name),
                "lgd": rel["tags"].get("ref:LGD:district") or "",
                "wikidata": rel["tags"].get("wikidata") or "",
                "geom": geom,
            }
        )
    districts.sort(key=lambda d: d["name"])
    print(f"      districts assembled inside UP: {len(districts)}", flush=True)

    # Filter health and settlements precisely to UP state polygon
    from shapely import points as sh_points, STRtree

    def within_state(records, geom):
        if not records:
            return []
        pts = sh_points([r["lon"] for r in records], [r["lat"] for r in records])
        mask = geom.contains(pts)
        return [r for r, m in zip(records, mask) if m]

    settlements = within_state(dp.settlements, state_geom)
    health_up = within_state(dp.health_nodes + dp.health_areas, state_geom)
    # Health facilities near the border: keep every facility in the wider bbox
    # for nearest-facility search, but mark whether it is inside UP.
    health_all = dp.health_nodes + dp.health_areas
    for h in health_all:
        h["in_up"] = bool(state_geom.contains(Point(h["lon"], h["lat"])))
    # Roads: keep those intersecting UP state polygon
    roads = []
    for r in dp.roads:
        line = LineString([(lon, lat) for lat, lon in r["coords"]])
        if state_geom.intersects(line):
            roads.append(r)

    print(
        f"      inside UP: settlements={len(settlements):,} health={len(health_up):,} "
        f"(all bbox health={len(health_all):,}) roads={len(roads):,}",
        flush=True,
    )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "pbf_file": PBF.name,
        "state": {
            "name": STATE_NAME,
            "slug": slugify(STATE_NAME),
            "osm": f"relation/{state_rel['id']}",
            "iso": STATE_ISO,
            "geom": state_geom,
        },
        "districts": districts,
        "settlements": settlements,
        "health_all": health_all,      # includes cross-border facilities for distance search
        "health_up": [h for h in health_all if h["in_up"]],
        "roads": roads,
    }
    with gzip.open(OUT, "wb", compresslevel=3) as f:
        pickle.dump(payload, f, protocol=pickle.HIGHEST_PROTOCOL)
    print(f"Wrote {OUT} ({OUT.stat().st_size / 1e6:.1f} MB) in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
