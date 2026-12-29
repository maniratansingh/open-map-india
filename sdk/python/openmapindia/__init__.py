"""
OpenMapIndia — zero-dependency Python SDK (v2.1.0).

    from openmapindia import OpenMapIndia

    omi = OpenMapIndia()
    state = omi.get_state("uttar_pradesh")
    basti = omi.get_district("basti")
    nearest = omi.find_nearest_settlement(26.85, 82.85)

By default data is fetched from the jsDelivr mirror of the GitHub repository.
Pass ``base_url`` to use a pinned CDN tag, a self-hosted mirror, or a local
checkout::

    omi = OpenMapIndia(base_url="/path/to/open-map-india/api/v1")
"""
from __future__ import annotations

import datetime as _dt
import json
import math
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Union

__version__ = "2.1.0"

DEFAULT_BASE_URL = (
    "https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@main/api/v1"
)
DEFAULT_STATE = "uttar_pradesh"
_EARTH_R = 6371008.8


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in metres between two WGS84 coordinates."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * _EARTH_R * math.asin(min(1.0, math.sqrt(a)))


class OpenMapIndia:
    """Client for the OpenMapIndia static dataset."""

    def __init__(self, base_url: str = DEFAULT_BASE_URL, timeout: float = 30.0):
        self.base_url = str(base_url).rstrip("/")
        self.timeout = timeout
        self._cache: Dict[str, Any] = {}
        self._settlements: Dict[str, List[Dict[str, Any]]] = {}

    # ------------------------------------------------------------------ raw IO
    def _is_remote(self) -> bool:
        return self.base_url.startswith(("http://", "https://"))

    def _load(self, path: str) -> Any:
        if path in self._cache:
            return self._cache[path]
        if self._is_remote():
            url = f"{self.base_url}/{path}"
            req = urllib.request.Request(
                url, headers={"User-Agent": f"openmapindia-python/{__version__}"}
            )
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        else:
            base = Path(self.base_url)
            if base.is_file():
                base = base.parent
            with open(base / path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
        self._cache[path] = data
        return data

    # ---------------------------------------------------------------- metadata
    def get_index(self) -> Dict[str, Any]:
        """Coverage summary (``india.json``)."""
        return self._load("india.json")

    def get_manifest(self) -> Dict[str, Any]:
        """File manifest with sizes and snapshot metadata."""
        return self._load("manifest.json")

    def get_search_index(self) -> List[Dict[str, Any]]:
        """District search index."""
        return self._load("search_index.json")

    def get_freshness(self) -> Dict[str, Any]:
        """Snapshot age helper: {snapshot, version, age_days}."""
        idx = self.get_index()
        age = None
        try:
            snap = _dt.date.fromisoformat(str(idx["snapshot"]))
            age = max(0, (_dt.date.today() - snap).days)
        except Exception:
            pass
        return {"snapshot": idx.get("snapshot"), "version": idx.get("version"), "age_days": age}

    # ----------------------------------------------------- states & districts
    def get_state(self, state_slug: str = DEFAULT_STATE) -> Dict[str, Any]:
        """State dossier with districts, rankings and analytics."""
        return self._load(f"states/{state_slug}.json")

    def get_district(
        self, district_slug: str, state_slug: str = DEFAULT_STATE
    ) -> Dict[str, Any]:
        """Full district package: analytics, health facilities, settlements."""
        return self._load(f"districts/{state_slug}/{district_slug}.json")

    def list_districts(self, state_slug: str = DEFAULT_STATE) -> List[Dict[str, Any]]:
        """Districts of a state (sorted by name)."""
        return list(self.get_state(state_slug)["districts"])

    def search_districts(
        self, query: str, state_slug: str = DEFAULT_STATE
    ) -> List[Dict[str, Any]]:
        """Case-insensitive district search by name, slug or LGD code."""
        q = str(query).strip().lower()
        rows = []
        for d in self.list_districts(state_slug):
            rows.append(
                {
                    "slug": d["slug"],
                    "name": d["name"],
                    "lgd_code": d.get("lgd_code", ""),
                    "population": d.get("population"),
                    "centroid": d["centroid"],
                    "settlements": d["settlements"],
                    "median_health_km": d["health"]["median_km"],
                    "median_health_road_km": (d.get("health_road") or {}).get("median_km"),
                    "pct_within_5km_health": d["health"]["pct_within_5km"],
                    "pct_population_within_5km_health": (
                        (d.get("population_weighted") or {}).get("health") or {}
                    ).get("pct_within_5km"),
                    "median_road_km": d["roads"]["median_km"],
                    "pct_within_5km_road": d["roads"]["pct_within_5km"],
                }
            )
        if not q:
            return rows
        return [
            r
            for r in rows
            if q in r["name"].lower() or q in r["slug"] or q == str(r["lgd_code"])
        ]

    # ------------------------------------------------------------------ GeoJSON
    def get_districts_geojson(self, state_slug: str = DEFAULT_STATE) -> Dict[str, Any]:
        """District boundaries as a GeoJSON FeatureCollection (simplified)."""
        return self._load(f"geo/{state_slug}_districts.geojson")

    def get_health_facilities_geojson(self, state_slug: str = DEFAULT_STATE) -> Dict[str, Any]:
        """Mapped health facilities as a GeoJSON FeatureCollection of points."""
        return self._load(f"geo/{state_slug}_health_facilities.geojson")

    def get_arterial_roads_geojson(self, state_slug: str = DEFAULT_STATE) -> Dict[str, Any]:
        """Arterial road ways as a GeoJSON FeatureCollection of lines."""
        return self._load(f"geo/{state_slug}_arterial_roads.geojson")

    # ---------------------------------------------------- settlement gazetteer
    def get_settlements_index(self, state_slug: str = DEFAULT_STATE) -> List[Dict[str, Any]]:
        """State-wide compact settlement index as list of dicts.

        Each row: id, name, lat, lon, type, district_slug, health_distance_m,
        health_road_distance_m, road_distance_m, population.
        """
        if state_slug not in self._settlements:
            raw = self._load(f"states/{state_slug}/settlements.json")
            self._settlements[state_slug] = [
                {
                    "id": row[0],
                    "name": row[1],
                    "lat": row[2],
                    "lon": row[3],
                    "type": row[4],
                    "district_slug": row[5],
                    "health_distance_m": row[6],
                    "health_road_distance_m": row[7],
                    "road_distance_m": row[8],
                    "population": row[9] if len(row) > 9 else None,
                }
                for row in raw["settlements"]
            ]
        return self._settlements[state_slug]

    def search_settlements(
        self,
        query: str,
        district_slug: Optional[str] = None,
        limit: int = 25,
        state_slug: str = DEFAULT_STATE,
    ) -> List[Dict[str, Any]]:
        """Substring search over settlement names (prefix matches first)."""
        q = str(query or "").strip().lower()
        prefix: List[Dict[str, Any]] = []
        contains: List[Dict[str, Any]] = []
        for s in self.get_settlements_index(state_slug):
            if district_slug and s["district_slug"] != district_slug:
                continue
            nm = s["name"].lower()
            if not q or nm.startswith(q):
                prefix.append(s)
            elif q in nm:
                contains.append(s)
            if len(prefix) >= limit:
                break
        return (prefix + contains)[:limit]

    def find_nearest_settlement(
        self,
        lat: float,
        lon: float,
        max_km: Optional[float] = None,
        named_only: bool = True,
        state_slug: str = DEFAULT_STATE,
    ) -> Optional[Dict[str, Any]]:
        """Nearest settlement to a WGS84 coordinate (reverse lookup).

        All published settlements are named; ``named_only`` is kept for
        backwards compatibility.
        """
        best = None
        best_d = float("inf")
        for s in self.get_settlements_index(state_slug):
            d = haversine_meters(lat, lon, s["lat"], s["lon"])
            if d < best_d:
                best_d, best = d, s
        if best is None:
            return None
        if max_km is not None and best_d > max_km * 1000:
            return None
        return {
            **best,
            "distance_m": round(best_d),
            "distance_km": round(best_d / 1000.0, 2),
        }

    def find_settlement(
        self,
        name_or_id: Union[str, int],
        district_slug: str,
        state_slug: str = DEFAULT_STATE,
    ) -> Optional[Dict[str, Any]]:
        """Find a settlement inside one district by id or exact name."""
        district = self.get_district(district_slug, state_slug)
        q = str(name_or_id).strip()
        ql = q.lower()
        for s in district.get("settlements", []):
            if str(s.get("id")) == q or s.get("name", "").lower() == ql:
                return s
        return None

    def iter_settlements(
        self,
        district_slug: str,
        state_slug: str = DEFAULT_STATE,
        predicate=None,
    ):
        """Iterate settlements of a district, optionally filtered by predicate."""
        for s in self.get_district(district_slug, state_slug).get("settlements", []):
            if predicate is None or predicate(s):
                yield s

    def find_settlements_near(
        self,
        lat: float,
        lon: float,
        radius_km: float = 5.0,
        limit: int = 100,
        state_slug: str = DEFAULT_STATE,
    ) -> List[Dict[str, Any]]:
        """Settlements within a straight-line radius (km) of a point, nearest first."""
        max_m = radius_km * 1000.0
        out = []
        for s in self.get_settlements_index(state_slug):
            d = haversine_meters(lat, lon, s["lat"], s["lon"])
            if d <= max_m:
                out.append({**s, "distance_m": round(d), "distance_km": round(d / 1000.0, 2)})
        out.sort(key=lambda r: r["distance_m"])
        return out[:limit]

    def find_settlements_in_bbox(
        self,
        min_lat: float,
        min_lon: float,
        max_lat: float,
        max_lon: float,
        district_slug: Optional[str] = None,
        limit: int = 500,
        state_slug: str = DEFAULT_STATE,
    ) -> List[Dict[str, Any]]:
        """Settlements inside a lat/lon bounding box, optionally within one district."""
        out = []
        for s in self.get_settlements_index(state_slug):
            if not (min_lat <= s["lat"] <= max_lat and min_lon <= s["lon"] <= max_lon):
                continue
            if district_slug and s["district_slug"] != district_slug:
                continue
            out.append(s)
            if len(out) >= limit:
                break
        return out

    def underserved_settlements(
        self,
        min_health_km: float = 5.0,
        district_slug: Optional[str] = None,
        limit: int = 100,
        named_only: bool = False,
        metric: str = "straight",
        state_slug: str = DEFAULT_STATE,
    ) -> List[Dict[str, Any]]:
        """Settlements farther than min_health_km from a mapped health facility.

        metric: "straight" (default) or "road" (approximate road-graph distance).
        """
        min_m = min_health_km * 1000.0
        field = "health_road_distance_m" if metric == "road" else "health_distance_m"
        out = []
        for s in self.get_settlements_index(state_slug):
            if district_slug is not None and s["district_slug"] != district_slug:
                continue
            d = s.get(field)
            if d is None:
                continue
            if d >= min_m:
                out.append({**s, "metric_distance_m": d})
        out.sort(key=lambda s: -s["metric_distance_m"])
        return out[:limit]

    def find_district(
        self,
        lat: float,
        lon: float,
        state_slug: str = DEFAULT_STATE,
    ) -> Optional[Dict[str, Any]]:
        """District GeoJSON properties containing this coordinate (±~40 m tolerance)."""
        key = f"__district_polys:{state_slug}"
        if key not in self._cache:
            fc = self.get_districts_geojson(state_slug)
            polys = []
            for f in fc.get("features", []):
                g = f.get("geometry") or {}
                if g.get("type") == "Polygon":
                    coords = [g["coordinates"]]
                elif g.get("type") == "MultiPolygon":
                    coords = g["coordinates"]
                else:
                    continue
                xs = [pt[0] for poly in coords for ring in poly for pt in ring]
                ys = [pt[1] for poly in coords for ring in poly for pt in ring]
                polys.append((f.get("properties", {}), coords, (min(xs), min(ys), max(xs), max(ys))))
            self._cache[key] = polys
        for props, coords, (minx, miny, maxx, maxy) in self._cache[key]:
            if not (minx <= lon <= maxx and miny <= lat <= maxy):
                continue
            for poly in coords:
                if _point_in_polygon(lon, lat, poly):
                    return props
        return None


def _point_in_ring(lon: float, lat: float, ring: List[List[float]]) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > lat) != (yj > lat)) and lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def _point_in_polygon(lon: float, lat: float, polygon: List[List[List[float]]]) -> bool:
    if not polygon or not _point_in_ring(lon, lat, polygon[0]):
        return False
    for hole in polygon[1:]:
        if _point_in_ring(lon, lat, hole):
            return False
    return True
