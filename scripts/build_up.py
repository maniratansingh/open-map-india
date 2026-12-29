#!/usr/bin/env python3
"""
OpenMapIndia — Uttar Pradesh dataset builder (v2.1).

Inputs:
  data/up_extract.pkl.gz     OSM extract (boundaries, places, health, roads)  — extract_up.py
  data/up_census_2011.json.gz Census 2011 village points (names, population)  — prepare_census.py
  data/up_road_graph.npz     OSM drivable-road graph for road distances        — extract_road_graph.py

Outputs: api/v1/** (static JSON/GeoJSON/CSV), REPORT.md, manifest.json.

Honest metrics:
  * straight-line distances AND approximate road-graph distances (OSM drivable
    graph, shortest path, node snapping) to the nearest mapped health facility
  * settlement = Census 2011 village (name, population, subdistrict) or OSM city/town
  * population-weighted district/state statistics
"""
from __future__ import annotations

import csv
import gzip
import json
import math
import pickle
import re
import shutil
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree
from shapely import STRtree, points as sh_points
from shapely.geometry import LineString, Point, mapping

ROOT = Path(__file__).resolve().parents[1]
EXTRACT = ROOT / "data" / "up_extract.pkl.gz"
CENSUS = ROOT / "data" / "up_census_2011.json.gz"
ROAD_GRAPH = ROOT / "data" / "up_road_graph.npz"
OUT = ROOT / "api" / "v1"
REPORT = ROOT / "REPORT.md"

VERSION = "2.1.0"
PBF_DATE = "2026-12-28"
EARTH_R = 6371008.8
TYPE_RANK = {
    "hospital": 6, "clinic": 5, "health_centre": 4,
    "doctor": 3, "health_post": 2, "health_facility": 1,
}


# --------------------------------------------------------------------------
def haversine_m(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_R * math.asin(math.sqrt(a))


def to_vec(lats, lons):
    lat = np.radians(np.asarray(lats, dtype=np.float64))
    lon = np.radians(np.asarray(lons, dtype=np.float64))
    return np.column_stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)])


def chord_to_m(chord):
    return 2.0 * EARTH_R * np.arcsin(np.clip(chord / 2.0, 0.0, 1.0))


def round_coords(obj, nd=5):
    if isinstance(obj, (list, tuple)):
        if obj and isinstance(obj[0], (int, float)):
            return [round(v, nd) for v in obj]
        return [round_coords(o, nd) for o in obj]
    return obj


def slugify(text):
    text = str(text).strip().lower().replace("&", " and ")
    text = re.sub(r"[^\w\s-]", "", text)
    return re.sub(r"[-\s]+", "_", text).strip("_")


def write_json(path: Path, obj, compact=True):
    path.parent.mkdir(parents=True, exist_ok=True)
    if compact:
        text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    else:
        text = json.dumps(obj, ensure_ascii=False, indent=2)
    path.write_text(text, encoding="utf-8")
    return path.stat().st_size


def pct(arr, threshold):
    return round(float((arr <= threshold).mean() * 100.0), 1) if len(arr) else None


def clean_name(s):
    return re.sub(r"\s+", " ", str(s or "")).strip()


# --------------------------------------------------------------------------
def dedupe_facilities(facilities):
    fac = sorted(
        facilities,
        key=lambda f: (-TYPE_RANK.get(f["type"], 0), 0 if f.get("name") else 1, 0 if f.get("in_up") else 1, f["osm"]),
    )
    norm = lambda s: re.sub(r"[^a-z0-9]+", "", (s or "").lower())
    kept = []
    by_name = defaultdict(list)
    for f in fac:
        key = norm(f["name"])
        duplicate = False
        if key:
            for k in by_name[key]:
                if abs(k["lat"] - f["lat"]) < 0.002 and abs(k["lon"] - f["lon"]) < 0.002:
                    if haversine_m(k["lat"], k["lon"], f["lat"], f["lon"]) <= 120:
                        duplicate = True
                        break
        if not duplicate:
            kept.append(f)
            if key:
                by_name[key].append(f)
    return kept


def assign_districts(lats, lons, districts):
    geoms = [d["geom"] for d in districts]
    areas = np.array([g.area for g in geoms])
    tree = STRtree(geoms)
    pts = sh_points(lons, lats)
    res = tree.query(pts, predicate="intersects")
    result = np.full(len(lats), -1, dtype=np.int32)
    for p_idx, d_idx in zip(res[0], res[1]):
        cur = result[p_idx]
        if cur == -1 or areas[d_idx] < areas[cur]:
            result[p_idx] = d_idx
    missing = np.where(result == -1)[0]
    if len(missing):
        dc_lat = np.array([d["geom"].representative_point().y for d in districts])
        dc_lon = np.array([d["geom"].representative_point().x for d in districts])
        dc_tree = cKDTree(to_vec(dc_lat, dc_lon))
        _, nn = dc_tree.query(to_vec(lats[missing], lons[missing]), k=1)
        result[missing] = nn
    return result, int(len(missing))


def summarize(h_m, road_h_m, r_m, population):
    """Unweighted + population-weighted summaries for one district/state."""
    h = np.asarray(h_m, dtype=np.float64)
    r = np.asarray(r_m, dtype=np.float64)
    rh = np.asarray(road_h_m, dtype=np.float64)
    pop = np.asarray(population, dtype=np.float64)
    rh_valid = np.isfinite(rh)

    out = {
        "settlements": int(len(h)),
        "health": {
            "avg_km": round(float(h.mean()) / 1000.0, 2) if len(h) else None,
            "median_km": round(float(np.median(h)) / 1000.0, 2) if len(h) else None,
            "p95_km": round(float(np.percentile(h, 95)) / 1000.0, 2) if len(h) else None,
            "pct_within_2km": pct(h, 2000),
            "pct_within_5km": pct(h, 5000),
            "pct_within_10km": pct(h, 10000),
            "beyond_5km": int((h > 5000).sum()),
            "beyond_10km": int((h > 10000).sum()),
        },
        "health_road": {
            "note": "Approximate road-graph distance to nearest mapped health facility (OSM drivable roads, node snapping, no turn restrictions).",
            "settlements": int(rh_valid.sum()),
            "avg_km": round(float(rh[rh_valid].mean()) / 1000.0, 2) if rh_valid.any() else None,
            "median_km": round(float(np.median(rh[rh_valid])) / 1000.0, 2) if rh_valid.any() else None,
            "p95_km": round(float(np.percentile(rh[rh_valid], 95)) / 1000.0, 2) if rh_valid.any() else None,
            "pct_within_2km": pct(rh[rh_valid], 2000),
            "pct_within_5km": pct(rh[rh_valid], 5000),
            "pct_within_10km": pct(rh[rh_valid], 10000),
            "beyond_5km": int((rh[rh_valid] > 5000).sum()),
        },
        "roads": {
            "avg_km": round(float(r.mean()) / 1000.0, 2) if len(r) else None,
            "median_km": round(float(np.median(r)) / 1000.0, 2) if len(r) else None,
            "p95_km": round(float(np.percentile(r, 95)) / 1000.0, 2) if len(r) else None,
            "pct_within_2km": pct(r, 2000),
            "pct_within_5km": pct(r, 5000),
            "beyond_5km": int((r > 5000).sum()),
        },
    }

    # population-weighted (Census 2011 villages; OSM towns have no weight)
    def wstat(vals, mask=None, thresholds=(2000, 5000, 10000)):
        m = (pop > 0) & np.isfinite(vals)
        if mask is not None:
            m &= mask
        w = pop[m]
        total = float(w.sum())
        if total <= 0:
            return None
        v = vals[m]
        res = {
            "population": int(total),
            "avg_km": round(float((v * w).sum() / total) / 1000.0, 2),
        }
        for t in thresholds:
            res[f"pct_within_{t // 1000}km"] = round(float(w[v <= t].sum() / total * 100.0), 1)
        return res

    out["population_total"] = int(pop[pop > 0].sum())
    out["population_weighted"] = {
        "health": wstat(h, thresholds=(2000, 5000, 10000)),
        "health_road": wstat(rh, mask=rh_valid, thresholds=(2000, 5000, 10000)),
        "road": wstat(r, thresholds=(2000, 5000)),
    }
    return out


def compute_road_distances(settle_lat, settle_lon, health_lat, health_lon):
    """Approximate road distance (metres) from every settlement to nearest health facility."""
    if not ROAD_GRAPH.exists():
        print("  WARNING: road graph missing — road_distance_m will be null", flush=True)
        return np.full(len(settle_lat), np.nan)
    from scipy.sparse import csr_matrix
    from scipy.sparse.csgraph import dijkstra

    g = np.load(ROAD_GRAPH)
    node_lat = g["node_lat"].astype(np.float64)
    node_lon = g["node_lon"].astype(np.float64)
    eu = g["edge_u"].astype(np.int64)
    ev = g["edge_v"].astype(np.int64)
    ew = g["edge_w"].astype(np.float64)
    n_nodes = len(node_lat)
    print(f"  road graph: {n_nodes:,} nodes · {len(eu):,} directed edges", flush=True)

    tree = cKDTree(to_vec(node_lat, node_lon))

    # snap every health facility to its nearest road node
    h_chord, h_node = tree.query(to_vec(health_lat, health_lon), k=1, workers=-1)
    h_snap = chord_to_m(h_chord)
    seed = np.full(n_nodes, np.inf, dtype=np.float64)
    np.minimum.at(seed, h_node, h_snap)
    seed_nodes = np.where(np.isfinite(seed))[0]

    # reversed graph + super source → one multi-source Dijkstra
    S = n_nodes
    rows = np.concatenate([ev, np.full(len(seed_nodes), S, dtype=np.int64)])
    cols = np.concatenate([eu, seed_nodes.astype(np.int64)])
    data = np.concatenate([ew, seed[seed_nodes]])
    graph = csr_matrix((data, (rows, cols)), shape=(n_nodes + 1, n_nodes + 1))
    dist = dijkstra(graph, directed=True, indices=S)
    node_dist = dist[:n_nodes]
    print(f"  dijkstra: {int(np.isfinite(node_dist).sum()):,} / {n_nodes:,} road nodes reachable from a facility", flush=True)

    s_chord, s_node = tree.query(to_vec(settle_lat, settle_lon), k=1, workers=-1)
    s_snap = chord_to_m(s_chord)
    road_dist = node_dist[s_node] + s_snap
    road_dist[~np.isfinite(road_dist)] = np.nan
    return road_dist


# --------------------------------------------------------------------------
def main():
    t0 = time.time()
    for p in (EXTRACT, CENSUS):
        if not p.exists():
            sys.exit(f"Missing input: {p}. Run scripts/extract_up.py and scripts/prepare_census.py first.")

    print("Loading inputs ...", flush=True)
    with gzip.open(EXTRACT, "rb") as f:
        ex = pickle.load(f)
    with gzip.open(CENSUS, "rt", encoding="utf-8") as f:
        census = json.load(f)

    state = ex["state"]
    districts = ex["districts"]
    slug_to_idx = {d["slug"]: i for i, d in enumerate(districts)}
    health_all = dedupe_facilities(ex["health_all"])
    roads = ex["roads"]

    # ---- settlements: Census 2011 villages + OSM cities/towns --------------
    settlements = []
    v_dist = []
    for c in census:
        d_idx = slug_to_idx.get(c["district_slug"])
        if d_idx is None:
            continue
        settlements.append({
            "id": c["id"],
            "name": clean_name(c["name"]),
            "type": "village",
            "source": "census2011",
            "lat": c["lat"], "lon": c["lon"],
            "population": int(c["population"]),
            "subdistrict": clean_name(c["subdistrict"]) or None,
        })
        v_dist.append(d_idx)

    osm_towns = [
        s for s in ex["settlements"]
        if s.get("name") and s["type"] in ("city", "town")
    ]
    if osm_towns:
        t_lats = [s["lat"] for s in osm_towns]
        t_lons = [s["lon"] for s in osm_towns]
        t_dist, _ = assign_districts(np.array(t_lats), np.array(t_lons), districts)
        for s, di in zip(osm_towns, t_dist):
            settlements.append({
                "id": s["id"],
                "name": clean_name(s["name"]),
                "type": s["type"],
                "source": "osm",
                "lat": s["lat"], "lon": s["lon"],
                "population": None,
                "subdistrict": None,
            })
            v_dist.append(int(di))
    v_dist = np.asarray(v_dist, dtype=np.int32)
    v_lats = np.array([s["lat"] for s in settlements], dtype=np.float64)
    v_lons = np.array([s["lon"] for s in settlements], dtype=np.float64)
    population = np.array([s["population"] or 0 for s in settlements], dtype=np.int64)
    census_count = sum(1 for s in settlements if s["source"] == "census2011")
    print(
        f"  settlements={len(settlements):,} (census={census_count:,}, osm_towns={len(osm_towns):,}) "
        f"population={int(population.sum()):,} health={len(health_all):,} roads={len(roads):,}",
        flush=True,
    )

    # ---- health facility district assignment -------------------------------
    h_lats = np.array([h["lat"] for h in health_all], dtype=np.float64)
    h_lons = np.array([h["lon"] for h in health_all], dtype=np.float64)
    h_in_up = np.array([bool(h.get("in_up")) for h in health_all])
    h_dist = np.full(len(health_all), -1, dtype=np.int32)
    idx_up = np.where(h_in_up)[0]
    if len(idx_up):
        h_dist[idx_up], _ = assign_districts(h_lats[idx_up], h_lons[idx_up], districts)

    # ---- nearest health facility (straight line + road graph) --------------
    print("Nearest health facility (straight line) ...", flush=True)
    h_tree = cKDTree(to_vec(h_lats, h_lons))
    chord, h_idx = h_tree.query(to_vec(v_lats, v_lons), k=1, workers=-1)
    health_m = np.round(chord_to_m(chord)).astype(np.int32)

    print("Nearest health facility (road graph) ...", flush=True)
    road_health_m = compute_road_distances(v_lats, v_lons, h_lats, h_lons)

    # ---- nearest arterial road ---------------------------------------------
    print("Building arterial road point index ...", flush=True)
    rp_lat, rp_lon, rp_road = [], [], []
    for ri, road in enumerate(roads):
        coords = road["coords"]
        for k, (lat, lon) in enumerate(coords):
            rp_lat.append(lat); rp_lon.append(lon); rp_road.append(ri)
            if k + 1 < len(coords):
                lat2, lon2 = coords[k + 1]
                d = haversine_m(lat, lon, lat2, lon2)
                n = int(d // 200)
                for j in range(1, n + 1):
                    t = j / (n + 1)
                    rp_lat.append(lat + (lat2 - lat) * t)
                    rp_lon.append(lon + (lon2 - lon) * t)
                    rp_road.append(ri)
    rp_lat = np.asarray(rp_lat, dtype=np.float64)
    rp_lon = np.asarray(rp_lon, dtype=np.float64)
    rp_road = np.asarray(rp_road, dtype=np.int32)
    print(f"  road sample points: {len(rp_lat):,}", flush=True)
    r_tree = cKDTree(to_vec(rp_lat, rp_lon))
    rchord, r_idx = r_tree.query(to_vec(v_lats, v_lons), k=1, workers=-1)
    road_m = np.round(chord_to_m(rchord)).astype(np.int32)

    # ---- clean output dirs --------------------------------------------------
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "states").mkdir(parents=True, exist_ok=True)
    (OUT / "districts" / state["slug"]).mkdir(parents=True, exist_ok=True)
    (OUT / "geo").mkdir(parents=True, exist_ok=True)

    by_district = defaultdict(list)
    for i, d_idx in enumerate(v_dist):
        by_district[int(d_idx)].append(i)
    facilities_by_district = defaultdict(list)
    for i in range(len(health_all)):
        if h_dist[i] >= 0:
            facilities_by_district[int(h_dist[i])].append(i)

    # ---- district files ----------------------------------------------------
    district_rows = []
    settlement_rows = []
    for d_idx, d in enumerate(districts):
        idxs = by_district.get(d_idx, [])
        idxs.sort(key=lambda i: (settlements[i]["name"].lower(), str(settlements[i]["id"])))
        geom = d["geom"]
        c = geom.centroid
        if not geom.contains(c):
            c = geom.representative_point()
        bbox = [round(b, 4) for b in geom.bounds]
        h_arr = health_m[idxs] if idxs else np.array([])
        rh_arr = road_health_m[idxs] if idxs else np.array([])
        r_arr = road_m[idxs] if idxs else np.array([])
        pop_arr = population[idxs] if idxs else np.array([])

        facilities = []
        for fi in sorted(facilities_by_district.get(d_idx, []), key=lambda j: (health_all[j]["name"].lower(), health_all[j]["type"])):
            h = health_all[fi]
            facilities.append({"osm": h["osm"], "name": h["name"], "type": h["type"], "coords": [round(h["lat"], 5), round(h["lon"], 5)]})

        villages = []
        n_census = 0
        for i in idxs:
            s = settlements[i]
            h = health_all[int(h_idx[i])]
            road = roads[int(rp_road[int(r_idx[i])])]
            rh = None
            if np.isfinite(road_health_m[i]):
                rh = int(round(float(road_health_m[i])))
            if s["source"] == "census2011":
                n_census += 1
            villages.append({
                "id": s["id"],
                "name": s["name"],
                "type": s["type"],
                "source": s["source"],
                "coords": [s["lat"], s["lon"]],
                "population": s["population"],
                "subdistrict": s["subdistrict"],
                "nearest_health": {
                    "name": h["name"],
                    "type": h["type"],
                    "distance_m": int(health_m[i]),
                    "road_distance_m": rh,
                    "coords": [round(h["lat"], 5), round(h["lon"], 5)],
                },
                "nearest_road": {
                    "ref": road["ref"],
                    "grade": road["grade"],
                    "distance_m": int(road_m[i]),
                    "coords": [round(float(rp_lat[int(r_idx[i])]), 5), round(float(rp_lon[int(r_idx[i])]), 5)],
                },
            })
            settlement_rows.append([
                s["id"], s["name"], s["lat"], s["lon"], s["type"], d["slug"],
                int(health_m[i]), rh, int(road_m[i]),
                s["population"] if s["population"] is not None else None,
            ])

        analytics = summarize(h_arr, rh_arr, r_arr, pop_arr)
        analytics["by_type"] = dict(sorted(Counter(s["type"] for s in villages).items()))
        analytics["by_source"] = dict(sorted(Counter(s["source"] for s in villages).items()))
        analytics["named_settlements"] = len(villages)

        doc = {
            "project": "OpenMapIndia",
            "version": VERSION,
            "snapshot": PBF_DATE,
            "state": state["name"],
            "state_slug": state["slug"],
            "district": d["name"],
            "district_slug": d["slug"],
            "osm": d["osm"],
            "lgd_code": d["lgd"],
            "wikidata": d["wikidata"],
            "centroid": [round(c.y, 5), round(c.x, 5)],
            "bbox": bbox,
            "settlement_count": len(villages),
            "named_settlement_count": len(villages),
            "census_village_count": n_census,
            "population": analytics["population_total"],
            "health_facility_count": len(facilities),
            "analytics": analytics,
            "health_facilities": facilities,
            "settlements": villages,
            "_links": {
                "state": f"../states/{state['slug']}.json",
                "national": "../india.json",
                "districts_geojson": f"../geo/{state['slug']}_districts.geojson",
            },
        }
        write_json(OUT / "districts" / state["slug"] / f"{d['slug']}.json", doc)

        district_rows.append({
            "name": d["name"],
            "slug": d["slug"],
            "lgd_code": d["lgd"],
            "centroid": [round(c.y, 5), round(c.x, 5)],
            "bbox": bbox,
            "settlements": len(villages),
            "named_settlements": len(villages),
            "census_villages": n_census,
            "osm_places": len(villages) - n_census,
            "population": analytics["population_total"],
            "health_facilities": len(facilities),
            "health": analytics["health"],
            "health_road": analytics["health_road"],
            "roads": analytics["roads"],
            "population_weighted": analytics["population_weighted"],
        })
    print(f"  wrote {len(districts)} district files", flush=True)

    # ---- state dossier -----------------------------------------------------
    state_analytics = summarize(health_m, road_health_m, road_m, population)
    state_analytics["by_type"] = dict(sorted(Counter(s["type"] for s in settlements).items()))
    state_analytics["by_source"] = dict(sorted(Counter(s["source"] for s in settlements).items()))
    state_analytics["named_settlements"] = len(settlements)

    ranked_worst = sorted(district_rows, key=lambda r: r["health"]["median_km"] or 0, reverse=True)
    ranked_best = sorted(
        [r for r in district_rows if r["settlements"] >= 100],
        key=lambda r: r["health"]["median_km"] or 0,
    )

    def brief(r):
        pw = r["population_weighted"]["health"] or {}
        pwr = r["population_weighted"]["health_road"] or {}
        return {
            "name": r["name"],
            "slug": r["slug"],
            "settlements": r["settlements"],
            "population": r["population"],
            "median_health_km": r["health"]["median_km"],
            "pct_within_5km_health": r["health"]["pct_within_5km"],
            "median_health_road_km": r["health_road"]["median_km"],
            "pct_population_within_5km_health": pw.get("pct_within_5km"),
            "pct_population_within_5km_health_road": pwr.get("pct_within_5km"),
            "median_road_km": r["roads"]["median_km"],
            "pct_within_5km_road": r["roads"]["pct_within_5km"],
        }

    total_pop = int(population.sum())
    state_doc = {
        "project": "OpenMapIndia",
        "version": VERSION,
        "snapshot": PBF_DATE,
        "state": state["name"],
        "state_slug": state["slug"],
        "iso": state["iso"],
        "osm": state["osm"],
        "centroid": [round(state["geom"].centroid.y, 5), round(state["geom"].centroid.x, 5)],
        "bbox": [round(b, 4) for b in state["geom"].bounds],
        "sources": {
            "settlements": "Census of India 2011 village points (via India Geodata, CC0) + OpenStreetMap cities/towns",
            "health_facilities": "OpenStreetMap",
            "roads": "OpenStreetMap",
            "boundaries": "OpenStreetMap",
        },
        "settlement_count": len(settlements),
        "named_settlement_count": len(settlements),
        "census_village_count": census_count,
        "population": total_pop,
        "health_facility_count": int(sum(len(v) for v in facilities_by_district.values())),
        "arterial_road_way_count": len(roads),
        "analytics": state_analytics,
        "districts": sorted(district_rows, key=lambda r: r["name"]),
        "rankings": {
            "most_isolated_districts": [brief(r) for r in ranked_worst[:10]],
            "best_served_districts": [brief(r) for r in ranked_best[:10]],
        },
        "_links": {
            "national": "../india.json",
            "districts_directory": f"districts/{state['slug']}",
            "settlements_index": f"states/{state['slug']}/settlements.json",
            "districts_csv": f"states/{state['slug']}/districts.csv",
            "geojson": {
                "districts": f"geo/{state['slug']}_districts.geojson",
                "health_facilities": f"geo/{state['slug']}_health_facilities.geojson",
                "arterial_roads": f"geo/{state['slug']}_arterial_roads.geojson",
            },
        },
    }
    write_json(OUT / "states" / f"{state['slug']}.json", state_doc)

    # ---- compact statewide settlement index --------------------------------
    print("Writing state settlement index ...", flush=True)
    settlement_rows.sort(key=lambda r: (r[5], str(r[1]).lower()))
    write_json(OUT / "states" / state["slug"] / "settlements.json", {"settlements": settlement_rows})

    # ---- district summary CSV ----------------------------------------------
    csv_path = OUT / "states" / state["slug"] / "districts.csv"
    csv_cols = [
        "name", "slug", "lgd_code", "settlements", "census_villages", "osm_places", "population",
        "health_facilities", "median_health_km", "avg_health_km", "pct_within_2km_health",
        "pct_within_5km_health", "pct_within_10km_health", "beyond_5km_health", "beyond_10km_health",
        "median_health_road_km", "avg_health_road_km", "pct_within_5km_health_road",
        "median_road_km", "avg_road_km", "pct_within_2km_road", "pct_within_5km_road", "beyond_5km_road",
        "pct_population_within_5km_health", "pct_population_within_5km_health_road",
    ]
    with open(csv_path, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(csv_cols)
        for r in sorted(district_rows, key=lambda r: r["name"]):
            h, rh, rd = r["health"], r["health_road"], r["roads"]
            pw = r["population_weighted"]["health"] or {}
            pwr = r["population_weighted"]["health_road"] or {}
            w.writerow([
                r["name"], r["slug"], r["lgd_code"], r["settlements"], r["census_villages"], r["osm_places"], r["population"],
                r["health_facilities"], h["median_km"], h["avg_km"], h["pct_within_2km"], h["pct_within_5km"],
                h["pct_within_10km"], h["beyond_5km"], h["beyond_10km"],
                rh["median_km"], rh["avg_km"], rh["pct_within_5km"],
                rd["median_km"], rd["avg_km"], rd["pct_within_2km"], rd["pct_within_5km"], rd["beyond_5km"],
                pw.get("pct_within_5km"), pwr.get("pct_within_5km"),
            ])

    # ---- search index (districts) ------------------------------------------
    search_index = [
        {
            "name": r["name"], "slug": r["slug"], "state": state["name"], "state_slug": state["slug"],
            "lat": r["centroid"][0], "lon": r["centroid"][1], "bbox": r["bbox"],
            "settlements": r["settlements"], "named_settlements": r["named_settlements"],
            "population": r["population"],
            "median_health_km": r["health"]["median_km"],
            "median_health_road_km": r["health_road"]["median_km"],
            "pct_within_5km_health": r["health"]["pct_within_5km"],
            "pct_population_within_5km_health": (r["population_weighted"]["health"] or {}).get("pct_within_5km"),
        }
        for r in sorted(district_rows, key=lambda r: r["name"])
    ]
    write_json(OUT / "search_index.json", search_index)

    # ---- national root -----------------------------------------------------
    india_doc = {
        "project": "OpenMapIndia",
        "version": VERSION,
        "snapshot": PBF_DATE,
        "data_source": "OpenStreetMap via Geofabrik india-261228.osm.pbf + Census of India 2011 villages (India Geodata, CC0)",
        "license": {"data": "ODbL-1.0 (OpenStreetMap-derived) / CC0-1.0 (Census village points)", "code": "MIT"},
        "coverage": {
            "states": [state["slug"]],
            "state_names": [state["name"]],
            "note": "Uttar Pradesh is the first deep-coverage state. The schema and pipeline are state-agnostic; more states will be added without breaking changes.",
        },
        "stats": {
            "states": 1,
            "districts": len(districts),
            "settlements": len(settlements),
            "named_settlements": len(settlements),
            "census_villages": census_count,
            "osm_places": len(settlements) - census_count,
            "population": total_pop,
            "health_facilities": state_doc["health_facility_count"],
            "arterial_road_ways": len(roads),
        },
        "scope": state["name"],
        "analytics": state_analytics,
        "states": [
            {
                "state": state["name"], "state_slug": state["slug"], "iso": state["iso"], "coverage": "deep",
                "districts": len(districts), "settlements": len(settlements),
                "named_settlements": len(settlements), "population": total_pop,
                "analytics": state_analytics, "_ref": f"./states/{state['slug']}.json",
            }
        ],
        "endpoints": {
            "national": "india.json",
            "search_index": "search_index.json",
            "manifest": "manifest.json",
            "state": "states/{state_slug}.json",
            "district": "districts/{state_slug}/{district_slug}.json",
            "settlements_index": "states/{state_slug}/settlements.json",
            "districts_csv": "states/{state_slug}/districts.csv",
            "districts_geojson": "geo/{state_slug}_districts.geojson",
            "health_facilities_geojson": "geo/{state_slug}_health_facilities.geojson",
            "arterial_roads_geojson": "geo/{state_slug}_arterial_roads.geojson",
        },
        "_ref": f"./states/{state['slug']}.json",
    }
    write_json(OUT / "india.json", india_doc)

    # ---- GeoJSON -----------------------------------------------------------
    print("Writing GeoJSON ...", flush=True)

    def feature_collection(features, simplify_tol=None):
        feats = []
        for geom, props in features:
            g = geom.simplify(simplify_tol, preserve_topology=True) if simplify_tol else geom
            feats.append({"type": "Feature", "properties": props, "geometry": round_coords(mapping(g), 5)})
        return {"type": "FeatureCollection", "features": feats}

    dist_features = []
    for d_idx, d in enumerate(districts):
        row = next(r for r in district_rows if r["slug"] == d["slug"])
        dist_features.append((d["geom"], {
            "name": d["name"], "slug": d["slug"], "osm": d["osm"], "lgd_code": d["lgd"], "wikidata": d["wikidata"],
            "centroid": [row["centroid"][1], row["centroid"][0]],
            "settlements": row["settlements"], "population": row["population"],
            "health_facilities": row["health_facilities"],
            "median_health_km": row["health"]["median_km"],
            "pct_within_5km_health": row["health"]["pct_within_5km"],
            "median_health_road_km": row["health_road"]["median_km"],
            "median_road_km": row["roads"]["median_km"],
            "pct_within_5km_road": row["roads"]["pct_within_5km"],
            "pct_population_within_5km_health": (row["population_weighted"]["health"] or {}).get("pct_within_5km"),
        }))
    write_json(OUT / "geo" / f"{state['slug']}_districts.geojson", feature_collection(dist_features, simplify_tol=0.0004))

    fac_features = []
    for i in range(len(health_all)):
        if h_dist[i] < 0:
            continue
        h = health_all[i]
        fac_features.append((Point(h["lon"], h["lat"]), {
            "osm": h["osm"], "name": h["name"], "type": h["type"], "district_slug": districts[int(h_dist[i])]["slug"],
        }))
    write_json(OUT / "geo" / f"{state['slug']}_health_facilities.geojson", feature_collection(fac_features))

    road_features = []
    for r in roads:
        road_features.append((LineString([(lon, lat) for lat, lon in r["coords"]]), {
            "osm": f"way/{r['id']}", "ref": r["ref"], "name": r["name"], "grade": r["grade"],
        }))
    write_json(OUT / "geo" / f"{state['slug']}_arterial_roads.geojson", feature_collection(road_features, simplify_tol=0.0003))

    # ---- manifest ----------------------------------------------------------
    files = {}
    for p in sorted(OUT.rglob("*")):
        if p.is_file() and p.name != "manifest.json":
            files[p.relative_to(OUT).as_posix()] = p.stat().st_size
    manifest = {
        "project": "OpenMapIndia",
        "version": VERSION,
        "snapshot": PBF_DATE,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "coverage": [state["slug"]],
        "counts": india_doc["stats"],
        "license": india_doc["license"],
        "files": files,
    }
    write_json(OUT / "manifest.json", manifest)

    # ---- report ------------------------------------------------------------
    print("Writing REPORT.md ...", flush=True)
    total_bytes = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    hh = state_analytics["health"]
    hrh = state_analytics["health_road"]
    rr = state_analytics["roads"]
    pwh = state_analytics["population_weighted"]["health"]
    pwhr = state_analytics["population_weighted"]["health_road"]

    L = []
    L.append("# OpenMapIndia — Uttar Pradesh Rural Access Report")
    L.append("")
    L.append(f"**Snapshot:** OSM extract {PBF_DATE} (Geofabrik `india-261228.osm.pbf`) + Census of India 2011 villages · **Version:** {VERSION}")
    L.append("")
    L.append("> Distances are **straight-line** and **approximate road-graph** distances from each settlement to the nearest mapped health facility. Road distance uses OSM drivable roads (shortest path, node snapping, no turn restrictions). Nothing here is a live navigation or emergency-dispatch service.")
    L.append("")
    L.append("## Coverage")
    L.append("")
    L.append(f"- **State:** Uttar Pradesh")
    L.append(f"- **Districts:** {len(districts)}")
    L.append(f"- **Settlements:** {len(settlements):,} named (Census 2011 villages: {census_count:,}; OSM cities/towns: {len(settlements)-census_count:,})")
    L.append(f"- **Census 2011 population covered by village points:** {total_pop:,}")
    L.append(f"- **Mapped health facilities:** {state_doc['health_facility_count']:,}")
    L.append(f"- **Arterial road ways:** {len(roads):,}")
    L.append(f"- **API payload size (uncompressed):** {total_bytes / 1e6:.1f} MB across {len(files)} files")
    L.append("")
    L.append("## Headline numbers")
    L.append("")
    L.append("| Metric | Value |")
    L.append("| :--- | ---: |")
    L.append(f"| Median straight-line distance to nearest mapped health facility | **{hh['median_km']} km** |")
    L.append(f"| Median road-graph distance to nearest mapped health facility | **{hrh['median_km']} km** |")
    L.append(f"| Settlements > 5 km (straight line) from a mapped health facility | {hh['beyond_5km']:,} ({round(100 - hh['pct_within_5km'], 1)}%) |")
    L.append(f"| Settlements > 10 km (straight line) from a mapped health facility | {hh['beyond_10km']:,} ({round(100 - hh['pct_within_10km'], 1)}%) |")
    if pwh:
        L.append(f"| **Population** within 5 km (straight line) of a mapped health facility | **{pwh['pct_within_5km']}%** of {pwh['population']:,} |")
        L.append(f"| **Population** within 5 km by road of a mapped health facility | **{pwhr['pct_within_5km']}%** of {pwhr['population']:,} |")
    L.append(f"| Median distance to nearest arterial road | **{rr['median_km']} km** |")
    L.append(f"| Settlements > 5 km from an arterial road | {rr['beyond_5km']:,} ({round(100 - rr['pct_within_5km'], 1)}%) |")
    L.append("")
    L.append("## Districts with the furthest median straight-line distance to a health facility")
    L.append("")
    L.append("| # | District | Villages | Population | Median health km | Median road km | % pop within 5 km (straight / road) |")
    L.append("| -: | :--- | ---: | ---: | ---: | ---: | ---: |")
    for i, r in enumerate(brief_rows(ranked_worst), 1):
        L.append(
            f"| {i} | {r['name']} | {r['settlements']:,} | {r['population']:,} | {r['median_health_km']} | "
            f"{r['road_median_km']} | {r['pop_within_5_straight']}% / {r['pop_within_5_road']}% |"
        )
    L.append("")
    L.append("## Best-served districts (lowest median straight-line distance)")
    L.append("")
    L.append("| # | District | Villages | Median health km | Median road km |")
    L.append("| -: | :--- | ---: | ---: | ---: |")
    for i, r in enumerate(brief_rows(ranked_best[:20]), 1):
        L.append(f"| {i} | {r['name']} | {r['settlements']:,} | {r['median_health_km']} | {r['road_median_km']} |")
    L.append("")
    L.append("## Most isolated individual villages")
    L.append("")
    L.append("| Village | Subdistrict | District | Population | Nearest facility (straight) | Road distance |")
    L.append("| :--- | :--- | :--- | ---: | ---: | ---: |")
    order = np.argsort(-health_m)[:25]
    for i in order:
        i = int(i)
        s = settlements[i]
        d = districts[int(v_dist[i])]
        rh = road_health_m[i]
        L.append(
            f"| {s['name']} | {s['subdistrict'] or '—'} | {d['name']} | {s['population'] or '—'} | "
            f"{round(int(health_m[i]) / 1000.0, 1)} km | {round(float(rh) / 1000.0, 1) if np.isfinite(rh) else '—'} km |"
        )
    L.append("")
    L.append("## Method & caveats")
    L.append("")
    L.append("- **Settlements:** Census of India 2011 village points (names, population, subdistrict) matched by LGD district code, plus OpenStreetMap cities/towns. Unnamed OSM hamlets are no longer published.")
    L.append("- **Health facilities:** OSM nodes and way areas tagged hospital/clinic/doctors/health_post/health centre; pharmacies, labs, dentists excluded; node/area duplicates merged. These are *mapped* facilities, not an official PHC/CHC registry.")
    L.append("- **Straight-line distance:** haversine from the village point to the nearest facility point.")
    L.append("- **Road distance (approximate):** shortest path on the OSM drivable-road graph (motorway → residential/living street/road + links), facility snapped to its nearest road node, settlement snapped to its nearest road node. Turn restrictions, one-way directionality is respected, but minor roads/tracks are excluded and snapping is approximate. Use for screening, not for emergency dispatch.")
    L.append("- **Population weighting:** Census 2011 village population; OSM cities/towns have no weight.")
    L.append("- **OSM completeness varies**; Census village coordinates are approximate centroids/points from the Census 2011 village dataset.")
    L.append("- **No live routing/ETA/navigation** in this dataset.")
    L.append("")
    L.append("## Using it as a dependency")
    L.append("")
    L.append("```javascript")
    L.append('import { OpenMapIndia } from "https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/sdk/index.js";')
    L.append("const omi = new OpenMapIndia();")
    L.append('const state = await omi.getState("uttar_pradesh");')
    L.append('const basti = await omi.getDistrict("basti");')
    L.append("const nearest = await omi.findNearestSettlement(26.85, 82.85);")
    L.append("```")
    L.append("")
    L.append("See `README.md` and `API_REFERENCE.md` for the full interface.")
    L.append("")
    REPORT.write_text("\n".join(L), encoding="utf-8")

    print(
        f"Done in {time.time() - t0:.1f}s · api {total_bytes / 1e6:.1f} MB · "
        f"median straight {hh['median_km']} km · road {hrh['median_km']} km · "
        f"pop within 5 km {pwh['pct_within_5km'] if pwh else None}% / road {pwhr['pct_within_5km'] if pwhr else None}%",
        flush=True,
    )


def brief_rows(rows):
    out = []
    for r in rows:
        pw = r["population_weighted"]["health"] or {}
        pwr = r["population_weighted"]["health_road"] or {}
        out.append({
            "name": r["name"],
            "settlements": r["settlements"],
            "population": r["population"],
            "median_health_km": r["health"]["median_km"],
            "road_median_km": r["health_road"]["median_km"],
            "pop_within_5_straight": pw.get("pct_within_5km"),
            "pop_within_5_road": pwr.get("pct_within_5km"),
        })
    return out


if __name__ == "__main__":
    main()
