# OpenMapIndia

**Rural access data for Uttar Pradesh — as a dependency for map apps.**

OpenStreetMap shows you what is on the map. Basemaps and routing providers sell tiles and directions.
OpenMapIndia gives you the derived layer they don't:

- **107,477 named settlements** — every Census 2011 village in Uttar Pradesh (107,109) plus OSM cities/towns,
  with **population**, **subdistrict**, and **Census / LGD codes**,
- **nearest mapped health facility** for every settlement — **straight-line** distance **and approximate
  road-graph distance**, with facility name, type and coordinates,
- **nearest arterial road** (motorway / trunk / primary / secondary) with distance,
- **population-weighted accessibility** + district rankings, all as static JSON/GeoJSON on jsDelivr and a
  zero-dependency SDK (JavaScript + Python).

Snapshot: OSM extract **2026-12-28** + Census 2011 villages · **v2.1.0** · Coverage: **Uttar Pradesh** (75 districts).

```
CDN base   https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/api/v1
SDK (ESM)  https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/sdk/index.js
Widget     https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/sdk/widget.js
```

[Live atlas, playground & docs](https://maniratansingh.github.io/open-map-india/) · [API reference](API_REFERENCE.md) · [Report](REPORT.md) · [Changelog](CHANGELOG.md) · [ODbL guide](ODBL_GUIDE.md) · [Notice](NOTICE.md)

---

## What this is — and what it is not

**It is** a derived **Uttar Pradesh rural-access data layer** for developers building map applications for UP:

- 107,477 named settlements joined to districts by LGD code (villages) / point-in-polygon (towns),
- nearest **mapped** health facility by straight line and by approximate road shortest path,
- nearest arterial-road distance,
- village & district **population** (Census 2011) with population-weighted coverage metrics,
- district/state report cards and rankings, compact gazetteer index, reverse lookup, bbox/radius search,
- GeoJSON for district boundaries, health facilities and arterial roads,
- stable identifiers: Census village codes, OSM node/way ids, LGD district codes,
- a tiny embeddable district-card web component (`<openmapindia-district slug="basti">`).

**It is not:** a basemap, a tile server, a live navigation/routing engine, an ETA service, an official
PHC/CHC registry, or a Google Maps clone. Keep using OSM/CARTO/Protomaps/Mapbox/Google for basemaps and
OSRM/Valhalla/Google for directions.

---

## Snapshot at a glance

| Metric | Value |
| :--- | ---: |
| Coverage | Uttar Pradesh, India (75 districts) |
| Sources | Geofabrik `india-261228.osm.pbf` (OSM, ODbL) + Census of India 2011 villages via India Geodata (CC0) |
| Settlements (all named) | **107,477** (107,109 Census villages + 368 OSM cities/towns) |
| Population covered (Census 2011 villages) | **157.9 million** |
| Mapped health facilities | 8,757 |
| Arterial road ways | 31,715 |
| Median straight-line distance to a mapped health facility | **3.11 km** |
| Median road-graph distance to a mapped health facility | **5.02 km** |
| Settlements > 5 km (straight line) from a health facility | 21,239 (19.8%) |
| Population within 5 km (straight line / by road) | **81.4% / 53.7%** |
| Median distance to an arterial road | 2.23 km |
| API payload | 61.9 MB uncompressed, 83 files (largest 9.1 MB) |

Full breakdown, district tables and caveats: [`REPORT.md`](REPORT.md).

---

## Quick start

### 1. Browser / ESM — one import, no build step

```js
import { OpenMapIndia } from "https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/sdk/index.js";

const omi = new OpenMapIndia(); // reads from the jsDelivr mirror of this GitHub repo

// Reverse geocode + access metrics in one call
const nearest = await omi.findNearestSettlement(26.80, 82.72);
console.log(nearest.name, nearest.districtSlug, nearest.distanceKm + " km away");
console.log("health straight / road:", nearest.healthDistanceM, nearest.healthRoadDistanceM, "m");
console.log("population:", nearest.population);

const district = await omi.findDistrict(26.80, 82.72);           // district for any (lat, lon)
const nearby = await omi.findSettlementsNear(26.80, 82.72, 10);   // villages within 10 km
const box = await omi.findSettlementsInBBox(26.75, 82.65, 26.95, 82.85);
const gap = await omi.underservedSettlements({ minHealthKm: 5, metric: "road", districtSlug: "basti" });

const basti = await omi.getDistrict("basti");
console.log(basti.analytics.health.median_km, "km straight ·", basti.analytics.health_road.median_km, "km by road");

const boundaries = await omi.getDistrictsGeoJSON();               // MapLibre / Leaflet ready
const freshness = await omi.getFreshness();                       // { snapshot, version, ageDays }
```

Pin a release (`@v2.1.0`) in production; `@main` tracks the latest snapshot.

### 2. Install as a package (from GitHub)

```bash
npm install github:maniratansingh/open-map-india
pip install git+https://github.com/maniratansingh/open-map-india.git
```

```js
import { OpenMapIndia } from "openmapindia";
const omi = new OpenMapIndia();
```

```python
from openmapindia import OpenMapIndia

omi = OpenMapIndia()                       # jsDelivr CDN by default
state = omi.get_state("uttar_pradesh")     # 75 districts + rankings + population-weighted stats
basti = omi.get_district("basti")
print(omi.find_nearest_settlement(26.7973, 82.7184))
print(omi.underserved_settlements(min_health_km=5, metric="road", district_slug="basti")[:5])
print(omi.find_settlements_in_bbox(26.75, 82.65, 26.95, 82.85, limit=10))
print(omi.get_freshness())
```

### 3. REST / curl — no SDK at all

```bash
BASE=https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/api/v1

curl $BASE/india.json
curl $BASE/districts/uttar_pradesh/basti.json
curl $BASE/geo/uttar_pradesh_districts.geojson
curl $BASE/states/uttar_pradesh/settlements.json
```

### 4. Embed a live district card (two lines)

```html
<script type="module" src="https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/sdk/widget.js"></script>
<openmapindia-district slug="basti"></openmapindia-district>
```

See [`examples/widget.html`](examples/widget.html). Attributes: `slug`, `base-url`, `accent`, `no-attribution`.

### 5. Offline / self-hosted

```bash
git clone https://github.com/maniratansingh/open-map-india.git
cd open-map-india && python3 -m http.server 8000
```

Point the SDKs at your copy: `new OpenMapIndia({ baseUrl: "http://localhost:8000/api/v1" })` or
`OpenMapIndia(base_url="/path/to/open-map-india/api/v1")`.

---

## What developers get

| You need… | Use |
| :--- | :--- |
| Nearest settlement to a GPS point (offline reverse lookup) | `findNearestSettlement(lat, lon)` → name, district, population, straight & road health distance |
| Which district contains a point | `findDistrict(lat, lon)` |
| Settlements within a radius / in a bounding box | `findSettlementsNear(...)`, `findSettlementsInBBox(minLat, minLon, maxLat, maxLon)` |
| Villages far from care (by straight line or by road) | `underservedSettlements({ minHealthKm, metric: "straight" \| "road", districtSlug })` |
| District report card (straight line, road, population-weighted) | `getDistrict(slug)` / `getState()` |
| Ranked districts | `getState().rankings` |
| Settlement search / exact lookup | `searchSettlements(q)` / `findSettlement(nameOrId, district)` |
| District polygons for MapLibre/Leaflet/QGIS (with metrics) | `getDistrictsGeoJSON()` |
| Health facility points / arterial road lines | `getHealthFacilitiesGeoJSON()`, `getArterialRoadsGeoJSON()` |
| Spreadsheet / pandas summary | `states/uttar_pradesh/districts.csv` |
| Data freshness | `getFreshness()` → snapshot date + age in days |
| UI widget | `<openmapindia-district>` web component (`sdk/widget.js`) |
| Machine-readable contracts | [`schema/`](schema/) JSON Schema files + `manifest.json` |

Runnable examples: [`examples/nearest.mjs`](examples/nearest.mjs), [`examples/maplibre.html`](examples/maplibre.html),
[`examples/leaflet.html`](examples/leaflet.html), [`examples/widget.html`](examples/widget.html),
[`examples/python_report.py`](examples/python_report.py).

---

## Data layout

```
api/v1/
├── india.json                                  Coverage, totals, endpoint map
├── manifest.json                               Every file with byte size + counts
├── search_index.json                           75 district rows
├── states/uttar_pradesh.json                   State dossier + rankings
├── states/uttar_pradesh/settlements.json       Compact gazetteer (107,477 rows, reverse lookup)
├── states/uttar_pradesh/districts.csv          District summary table
├── districts/uttar_pradesh/{district}.json     75 full district packages
└── geo/
    ├── uttar_pradesh_districts.geojson         Boundaries + metrics for choropleths
    ├── uttar_pradesh_health_facilities.geojson Points
    └── uttar_pradesh_arterial_roads.geojson    Lines
```

A settlement looks like this:

```json
{
  "id": "180637",
  "name": "Khiri Ghat",
  "type": "village",
  "source": "census2011",
  "coords": [26.786, 82.719],
  "population": 4287,
  "subdistrict": "Basti",
  "nearest_health": {
    "name": "CHC Basti", "type": "hospital",
    "distance_m": 320, "road_distance_m": 650,
    "coords": [26.789, 82.722]
  },
  "nearest_road": {
    "ref": "NH27", "grade": "trunk",
    "distance_m": 410, "coords": [26.783, 82.716]
  }
}
```

Full schemas, coordinate conventions (`[lat, lon]` in API JSON vs `[lon, lat]` in GeoJSON), analytics fields and
method notes: [`API_REFERENCE.md`](API_REFERENCE.md). Machine-readable JSON Schemas: [`schema/`](schema/).

---

## Method

1. **Settlements:** Census of India 2011 village points (107,109 inside the 75 districts, matched by LGD
   district code) + OSM cities/towns (368). Every published settlement is **named** and has a population
   (Census villages) or is an OSM city/town.
2. **Boundaries & facilities & roads:** fresh OpenStreetMap extract `india-261228.osm.pbf`
   (`admin_level=4/5` boundaries, health facility nodes + area ways, arterial road ways).
3. **Straight-line distance:** haversine from settlement point to nearest facility point (all mapped
   facilities, including ones just across the state border).
4. **Road-graph distance (approximate):** directed OSM drivable-road graph (motorway → residential /
   living street / road + links) for the UP bounding region, health facilities and settlements snapped to
   their nearest road node, one multi-source Dijkstra pass. Respects one-way direction; ignores turn
   restrictions; minor tracks/service roads are excluded. Unreachable pairs (≈0.4%) are `null`.
5. **Nearest arterial road:** nearest point on motorway/trunk/primary/secondary geometry.
6. **Population weighting:** Census 2011 village populations; OSM city/town points carry no population weight.
7. **Aggregates:** unweighted + population-weighted per district and state.

### Known limits

- **Road distance is an approximation** from the OSM drivable graph with node snapping — good for screening,
  not for emergency dispatch, legal or navigation use. Straight-line distance is exact haversine but ignores roads.
- **Health facilities are OSM-mapped facilities** (hospital/clinic/doctors/health post/health centre;
  pharmacies, labs, dentists excluded), not an official PHC/CHC registry; no beds, hours, emergency or
  public/private flag yet. A missing mapped facility inflates distance.
- **Census 2011 village points** have approximate coordinates from the Census village dataset; boundaries and
  populations are 2011 vintage. 9,776 census villages with zero population are retained with `population: 0`.
- **Coverage is Uttar Pradesh only** in v2.1.0 (India-wide name, state-by-state expansion planned).
- **District boundary check:** one Census village point lies slightly outside its OSM district polygon bbox
  (Census 2011 vs current OSM boundary difference).

---

## Licence & attribution

- **OSM-derived data** (`api/`, `REPORT.md`): **ODbL 1.0** — keep **© OpenStreetMap contributors** visible.
- **Census 2011 village points** (names, population, coordinates): **CC0 1.0** (via India Geodata's
  `Census_Villages.parquet`, sourced from the Registrar General & Census Commissioner, India).
- **Code** (site, SDKs, widget, pipeline, examples): **MIT**.
- Details and plain-English obligations: [NOTICE.md](NOTICE.md) · [ODBL_GUIDE.md](ODBL_GUIDE.md) · [LICENSE](LICENSE).

---

## Rebuild / update the dataset

Requirements: Python 3.10+, Node 18+ (frontend / JS smoke test), ~5 GB free disk, ~10 minutes.

```bash
uv venv .venv --python 3.12 && source .venv/bin/activate
pip install -r scripts/requirements.txt

./scripts/run_pipeline.sh   # download PBF, extract, census, road graph, build api/v1 + REPORT.md, validate
```

Raw data (`india_tiles/`, `data/`) is git-ignored. `prepare_census.py` downloads the CC0 Census parquet
(28 MB) automatically when missing.

### Frontend (atlas & docs site)

React 19 + **May UI** (Apple-style design system) + MapLibre GL. Source in `site/`; built assets committed to
`ui/` + root `index.html` so GitHub Pages serves from the repo root.

```bash
# terminal 1: API + data on :8000
python3 -m http.server 8000
# terminal 2: dev server (proxies /api → :8000)
cd site && npm install && npm run dev

cd site && npm run build    # → ../ui/assets + ../index.html
```

### Tests

```bash
python3 scripts/validate.py   # structure, counts, size budgets, JSON Schema
python3 scripts/smoke_test.py # Python SDK
node scripts/smoke-test.mjs   # JS SDK against a local server
python3 examples/python_report.py
```

CI runs API validation, JSON Schema checks, both SDK smoke tests and verifies the committed frontend build
matches source. A monthly workflow refreshes the dataset from Geofabrik/Census and opens a PR-ready commit.

---

## Repository structure

```
.
├── index.html                 Built atlas + docs entry (GitHub Pages)
├── ui/                        Built frontend assets (hashed JS/CSS chunks)
├── site/                      React + May UI + MapLibre source (+ vendored May UI tgz)
├── api/v1/                    Static dataset (ODbL / CC0) — generated, committed
├── schema/                    JSON Schema contracts (india, state, district, manifest, settlement)
├── sdk/                       JS SDK (+ .d.ts), Python package (py.typed), widget.js
├── scripts/                   Pipeline, validation, smoke tests
├── examples/                  MapLibre, Leaflet, widget, Node & Python recipes
├── REPORT.md                  Generated UP access report
├── API_REFERENCE.md           Endpoint & schema reference
├── CHANGELOG.md               Release history
├── ODBL_GUIDE.md              Plain-English licence obligations
├── NOTICE.md / LICENSE        Attribution, ODbL + CC0 + MIT
└── .github/workflows/         CI + scheduled dataset refresh
```

## Roadmap

- Add states one at a time with the same schema (each becomes a `states/{slug}.json` pack).
- Join official health facility registries (PHC/CHC, beds, emergency, public/private).
- Publish to npm & PyPI; attach release data bundles (GeoJSON/CSV/Parquet).
- Tehsil/block boundaries; tiles for settlement dots; faster self-hosted road graph with turn restrictions.
