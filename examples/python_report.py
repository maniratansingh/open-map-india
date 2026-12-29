#!/usr/bin/env python3
"""Explain Uttar Pradesh rural access with 20 lines of Python.

Run:  python examples/python_report.py
      OMI_BASE_URL=../api/v1 python examples/python_report.py   # offline checkout
"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "sdk" / "python"))

from openmapindia import OpenMapIndia  # noqa: E402

base = os.environ.get("OMI_BASE_URL") or None
omi = OpenMapIndia(base_url=base) if base else OpenMapIndia()

# 1) Where is this GPS point? (Basti city)
nearest = omi.find_nearest_settlement(26.797313, 82.718401)
print(f"Nearest settlement to (26.7973, 82.7184): {nearest['name']} ({nearest['district_slug']}) — {nearest['distance_km']} km")

# 2) Which districts are furthest from a mapped health facility?
state = omi.get_state("uttar_pradesh")
print(f"\nUttar Pradesh — {state['settlement_count']:,} settlements across {len(state['districts'])} districts")
print(f"State median health-facility distance: {state['analytics']['health']['median_km']} km\n")
print("Most isolated districts:")
for d in state["rankings"]["most_isolated_districts"]:
    print(
        f"  {d['name']:<22} median {d['median_health_km']:>5} km straight / {d['median_health_road_km']:>5} km road"
        f"   {d['pct_within_5km_health']:>5}% within 5 km   ({d['settlements']:,} villages)"
    )

# 3) Villages in a district that are further than 10 km (straight line) from any mapped health facility
district = omi.get_district("basti")
far = [s for s in district["settlements"] if s["nearest_health"]["distance_m"] > 10_000]
print(f"\nBasti: {len(far)} of {district['settlement_count']:,} villages are > 10 km (straight line) from a mapped health facility")
for s in sorted(far, key=lambda s: -s["nearest_health"]["distance_m"])[:5]:
    print(
        f"  {s['name']:<28} {s['nearest_health']['distance_m'] / 1000:5.1f} km straight"
        f" / {s['nearest_health']['road_distance_m'] / 1000:5.1f} km road   (pop {s['population']:,})"
    )
