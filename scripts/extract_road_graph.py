#!/usr/bin/env python3
"""
OpenMapIndia — Uttar Pradesh drivable-road graph extractor.

Builds a compact directed road graph from OpenStreetMap drivable ways inside
the Uttar Pradesh bounding box. build_up.py uses it to compute an
*approximate* road distance from every settlement to its nearest health
facility (graph shortest path with node snapping).

Output: data/up_road_graph.npz
  node_lat, node_lon (float32), edge_u, edge_v (int32), edge_w (float32 metres)
"""
from __future__ import annotations

import math
import os
import time
from array import array
from pathlib import Path

import numpy as np
import osmium

ROOT = Path(__file__).resolve().parents[1]
PBF = Path(os.environ.get("OMI_PBF", ROOT / "india_tiles" / "india.osm.pbf"))
OUT = ROOT / "data" / "up_road_graph.npz"
UP_BBOX = (76.5, 23.5, 85.0, 31.0)

DRIVABLE = {
    "motorway", "trunk", "primary", "secondary", "tertiary",
    "unclassified", "residential", "living_street", "road",
    "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link",
}


class RoadHandler(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.nodes = {}
        self.eu = array("q")
        self.ev = array("q")
        self.ew = array("f")
        self.ways = 0
        self._last = time.time()

    def way(self, w):
        tags = w.tags
        if not tags:
            return
        hw = tags.get("highway")
        if hw not in DRIVABLE:
            return
        pts = []
        for nd in w.nodes:
            loc = nd.location
            if loc.valid():
                pts.append((nd.ref, loc.lat, loc.lon))
        if len(pts) < 2:
            return
        lo_min, la_min, lo_max, la_max = UP_BBOX
        if not any(la_min <= la <= la_max and lo_min <= lo <= lo_max for _, la, lo in pts):
            return
        self.ways += 1
        oneway = tags.get("oneway")
        if oneway == "no":
            mode = 0
        elif oneway in ("yes", "true", "1"):
            mode = 1
        elif oneway in ("-1", "reverse"):
            mode = -1
        elif hw == "motorway":
            mode = 1
        else:
            mode = 0

        nodes = self.nodes
        for ref, la, lo in pts:
            if ref not in nodes:
                nodes[ref] = (la, lo)

        eu, ev, ew = self.eu, self.ev, self.ew
        for i in range(len(pts) - 1):
            r1, la1, lo1 = pts[i]
            r2, la2, lo2 = pts[i + 1]
            if r1 == r2:
                continue
            dx = (lo2 - lo1) * 111320.0 * math.cos(math.radians((la1 + la2) * 0.5))
            dy = (la2 - la1) * 110540.0
            d = math.hypot(dx, dy)
            if d <= 0:
                continue
            if mode >= 0:
                eu.append(r1); ev.append(r2); ew.append(d)
            if mode <= 0:
                eu.append(r2); ev.append(r1); ew.append(d)

        if time.time() - self._last > 15:
            print(f"      ... {self.ways:,} ways, {len(self.eu):,} directed edges, {len(self.nodes):,} nodes", flush=True)
            self._last = time.time()


def main():
    t0 = time.time()
    print(f"Extracting UP road graph from {PBF} ...", flush=True)
    h = RoadHandler()
    h.apply_file(str(PBF), locations=True)
    print(f"      done: {h.ways:,} ways, {len(h.eu):,} directed edges, {len(h.nodes):,} nodes ({time.time()-t0:.0f}s)", flush=True)

    eu_ref = np.frombuffer(h.eu, dtype=np.int64)
    ev_ref = np.frombuffer(h.ev, dtype=np.int64)
    ew = np.frombuffer(h.ew, dtype=np.float32).astype(np.float32)
    ids = np.unique(np.concatenate([eu_ref, ev_ref]))

    all_ids = np.fromiter(h.nodes.keys(), dtype=np.int64, count=len(h.nodes))
    all_lat = np.fromiter((v[0] for v in h.nodes.values()), dtype=np.float32, count=len(h.nodes))
    all_lon = np.fromiter((v[1] for v in h.nodes.values()), dtype=np.float32, count=len(h.nodes))
    order = np.argsort(all_ids)
    all_ids = all_ids[order]
    all_lat = all_lat[order]
    all_lon = all_lon[order]
    pos = np.searchsorted(all_ids, ids)
    node_lat = all_lat[pos]
    node_lon = all_lon[pos]

    edge_u = np.searchsorted(ids, eu_ref).astype(np.int32)
    edge_v = np.searchsorted(ids, ev_ref).astype(np.int32)

    np.savez_compressed(
        OUT,
        node_lat=node_lat, node_lon=node_lon,
        edge_u=edge_u, edge_v=edge_v, edge_w=ew,
    )
    print(f"Wrote {OUT} ({OUT.stat().st_size/1e6:.1f} MB): {len(ids):,} nodes, {len(edge_u):,} directed edges in {time.time()-t0:.0f}s", flush=True)


if __name__ == "__main__":
    main()
