#!/usr/bin/env python3
"""Smoke test for the Python SDK against the local api/ checkout."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "sdk" / "python"))

from openmapindia import OpenMapIndia, haversine_meters  # noqa: E402

failures = 0


def check(name: str, cond: bool, extra: str = "") -> None:
    global failures
    if cond:
        print(f"ok   {name}" + (f" — {extra}" if extra else ""))
    else:
        print(f"FAIL {name}" + (f" — {extra}" if extra else ""))
        failures += 1


def main() -> int:
    omi = OpenMapIndia(base_url=str(ROOT / "api" / "v1"))
    idx = omi.get_index()
    check("get_index coverage", "uttar_pradesh" in idx["coverage"]["states"])

    districts = omi.list_districts()
    check("list_districts", len(districts) == idx["stats"]["districts"], f"{len(districts)} districts")

    hits = omi.search_districts("luck")
    check("search_districts('luck')", any(d["slug"] == "lucknow" for d in hits))

    basti = omi.get_district("basti")
    check("get_district('basti')", len(basti["settlements"]) == basti["settlement_count"],
          f"{basti['settlement_count']} settlements")

    nearest = omi.find_nearest_settlement(26.797313, 82.718401)
    check("find_nearest_settlement(Basti)", nearest is not None and nearest["distance_km"] < 15,
          f"{nearest['name']} ({nearest['district_slug']}) {nearest['distance_km']} km" if nearest else "None")

    exact = omi.find_settlement(nearest["name"], nearest["district_slug"])
    check("find_settlement", exact is not None)

    near = omi.find_settlements_near(26.797313, 82.718401, 25)
    check("find_settlements_near", len(near) > 0 and near[0]["distance_m"] <= 25000,
          f"{len(near)} within 25 km, nearest {near[0]['name'] if near else None}")

    dist = omi.find_district(26.797313, 82.718401)
    check("find_district(Basti)", dist is not None and dist.get("slug") == "basti",
          dist.get("name") if dist else "None")

    under = omi.underserved_settlements(min_health_km=5, limit=10)
    check("underserved_settlements", len(under) > 0 and all(s["health_distance_m"] >= 5000 for s in under),
          f"{len(under)} rows")

    under_road = omi.underserved_settlements(min_health_km=5, metric="road", limit=10)
    check("underserved_settlements (road)", len(under_road) > 0
          and all((s["health_road_distance_m"] or 0) >= 5000 for s in under_road)
          and all(s["health_road_distance_m"] is not None for s in under_road),
          f"{len(under_road)} rows")

    bbox_hits = omi.find_settlements_in_bbox(26.75, 82.65, 26.95, 82.85, limit=50)
    check("find_settlements_in_bbox", len(bbox_hits) > 0, f"{len(bbox_hits)} in Basti bbox")

    check("road distance present", nearest.get("health_road_distance_m") is not None
          and nearest["health_road_distance_m"] >= nearest["health_distance_m"] * 0.8,
          f"{nearest['health_distance_m']/1000:.1f} km straight / {nearest['health_road_distance_m']/1000:.1f} km road")

    idx = omi.get_settlements_index()
    check("all published settlements are named", all(bool(s["name"]) for s in idx), f"{len(idx):,} rows")

    fresh = omi.get_freshness()
    check("get_freshness", fresh.get("snapshot") is not None and fresh.get("age_days") is not None,
          f"snapshot {fresh.get('snapshot')}, {fresh.get('age_days')} days old")

    road_kw = omi.get_district("sonbhadra")
    check("road distance analytics", road_kw["analytics"]["health_road"]["median_km"] > 0
          and road_kw["analytics"]["population_weighted"]["health_road"]["pct_within_5km"] > 0)

    hits = omi.search_settlements(nearest["name"][:3], limit=5)
    check("search_settlements", len(hits) > 0 and all(s["name"] for s in hits))

    geo = omi.get_districts_geojson()
    check("get_districts_geojson", geo["type"] == "FeatureCollection" and len(geo["features"]) == len(districts))

    facilities = omi.get_health_facilities_geojson()
    check("get_health_facilities_geojson", len(facilities["features"]) > 100,
          f"{len(facilities['features'])} features")

    roads = omi.get_arterial_roads_geojson()
    check("get_arterial_roads_geojson", len(roads["features"]) > 100, f"{len(roads['features'])} features")

    check("haversine", abs(haversine_meters(0, 0, 0, 1) - 111195) < 200)

    if failures:
        print(f"\n{failures} check(s) failed")
        return 1
    print("\nAll Python SDK smoke checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
