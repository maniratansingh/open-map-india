#!/usr/bin/env bash
# Rebuild api/v1 + REPORT.md from fresh OpenStreetMap + Census 2011 data, then validate.
# Requirements: Python with scripts/requirements.txt, Node 18+, ~5 GB free disk, ~10 min.
# Raw data (india_tiles/, data/) is git-ignored and never committed.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PY="${PYTHON:-$ROOT/.venv/bin/python}"
if [ ! -x "$PY" ]; then
  PY="$(command -v python3)"
fi

mkdir -p india_tiles
if [ ! -f india_tiles/india.osm.pbf ] || [ "${OMI_REFRESH_PBF:-0}" = "1" ]; then
  echo "Downloading india-latest.osm.pbf from Geofabrik ..."
  curl -L -C - -o india_tiles/india.osm.pbf https://download.geofabrik.de/asia/india-latest.osm.pbf
fi

echo "1/5 Extracting Uttar Pradesh features from OSM ..."
"$PY" scripts/extract_up.py

echo "2/5 Extracting UP drivable-road graph for road distances ..."
"$PY" scripts/extract_road_graph.py

echo "3/5 Preparing Census 2011 village points (CC0) ..."
"$PY" scripts/prepare_census.py

echo "4/5 Building api/v1 + REPORT.md ..."
"$PY" scripts/build_up.py

echo "5/5 Validating ..."
"$PY" scripts/validate.py
"$PY" scripts/smoke_test.py
if command -v node >/dev/null 2>&1; then
  node scripts/smoke-test.mjs
fi
echo "Done. Serve locally with: python3 -m http.server 8000"
