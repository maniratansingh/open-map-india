# OpenMapIndia — API Reference

Static, serverless JSON + GeoJSON API, version **2.1.0**, snapshot **2026-12-28** (OSM) + Census 2011 villages.
Coverage: **Uttar Pradesh, India** (75 districts); 107,477 named settlements; 157.9M people.

- **CDN base:** `https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@main/api/v1`
  (pin a release: `.../open-map-india@v2.1.0/api/v1`)
- **Same-origin base:** `./api/v1`
- **JSON Schema:** [`schema/`](schema/) — `india`, `state`, `district`, `manifest`, `settlement` contracts
- **SDK:** `sdk/index.js` (+ `index.d.ts`) · `sdk/python/openmapindia` (typed, `py.typed`) · `sdk/widget.js`
- **Licences:** OSM-derived parts **ODbL 1.0**; Census 2011 village points **CC0 1.0**; code **MIT**.
  See [NOTICE.md](NOTICE.md) and [ODBL_GUIDE.md](ODBL_GUIDE.md).

## Conventions

- API JSON coordinates: `coords` / `centroid` = **`[latitude, longitude]`**, WGS84 decimal degrees.
- GeoJSON (RFC 7946): coordinates = **`[longitude, latitude]`**.
- Distances in **metres** (`distance_m`, `healthDistanceM`, …) unless key ends in `_km`.
- `distance_m` = straight-line (haversine). `road_distance_m` / `health_road` = **approximate road-graph**
  shortest path on OSM drivable roads with node snapping (no turn restrictions; not navigation).
- `snapshot` = data snapshot date (UTC). `version` = API/data release (semver).

## Endpoint map

| Endpoint | File | What it is |
| :--- | :--- | :--- |
| National root | `india.json` | Coverage, totals, endpoint map, state analytics |
| Manifest | `manifest.json` | Every file in `api/v1` with byte size, counts, snapshot, licence |
| District search index | `search_index.json` | 75 district rows: centroid, bbox, population, headline metrics |
| State dossier | `states/uttar_pradesh.json` | Totals, analytics, population-weighted stats, district table, top-10 rankings |
| Settlement index | `states/uttar_pradesh/settlements.json` | 107,477 compact rows (reverse lookup / bbox / search) |
| District CSV | `states/uttar_pradesh/districts.csv` | District summary table (spreadsheet / pandas) |
| District package | `districts/uttar_pradesh/{district_slug}.json` | Analytics + facilities + settlements with distances |
| District boundaries | `geo/uttar_pradesh_districts.geojson` | Simplified polygons + metrics as properties |
| Health facilities | `geo/uttar_pradesh_health_facilities.geojson` | Points: osm id, name, type, district_slug |
| Arterial roads | `geo/uttar_pradesh_arterial_roads.geojson` | Lines: osm way, ref, name, grade |

---

## 1. `india.json`

```jsonc
{
  "project": "OpenMapIndia",
  "version": "2.1.0",
  "snapshot": "2026-12-28",
  "data_source": "OpenStreetMap via Geofabrik india-261228.osm.pbf + Census of India 2011 villages (India Geodata, CC0)",
  "license": { "data": "ODbL-1.0 (OpenStreetMap-derived) / CC0-1.0 (Census village points)", "code": "MIT" },
  "coverage": { "states": ["uttar_pradesh"], "state_names": ["Uttar Pradesh"], "note": "…" },
  "stats": {
    "states": 1,
    "districts": 75,
    "settlements": 107477,
    "named_settlements": 107477,
    "census_villages": 107109,
    "osm_places": 368,
    "population": 157934915,
    "health_facilities": 8757,
    "arterial_road_ways": 31715
  },
  "scope": "Uttar Pradesh",
  "analytics": { /* Analytics object — see §3 */ },
  "states": [ { "state": "Uttar Pradesh", "state_slug": "uttar_pradesh", "iso": "IN-UP",
                "coverage": "deep", "districts": 75, "settlements": 107477,
                "named_settlements": 107477, "population": 157934915,
                "analytics": { /* … */ }, "_ref": "./states/uttar_pradesh.json" } ],
  "endpoints": { /* template paths for every endpoint */ }
}
```

## 2. `states/{state_slug}.json`

Same shape as before plus `sources`, `population`, `census_village_count`; each district row now carries:
`settlements`, `named_settlements`, `census_villages`, `osm_places`, `population`, `health_facilities`,
`health`, `health_road`, `roads`, `population_weighted`. `rankings` rows include `population`,
`median_health_road_km`, `pct_population_within_5km_health`, `pct_population_within_5km_health_road`.

## 3. `districts/{state_slug}/{district_slug}.json`

```jsonc
{
  "project": "OpenMapIndia", "version": "2.1.0", "snapshot": "2026-12-28",
  "state": "Uttar Pradesh", "state_slug": "uttar_pradesh",
  "district": "Basti", "district_slug": "basti",
  "osm": "relation/…", "lgd_code": "131", "wikidata": "Q…",
  "centroid": [26.8, 82.7], "bbox": [82.2, 26.5, 82.9, 27.0],
  "settlement_count": 3215, "named_settlement_count": 3215, "census_village_count": 3213,
  "population": 2229312, "health_facility_count": 159,
  "analytics": { /* Analytics */ },
  "health_facilities": [
    { "osm": "node/…", "name": "…", "type": "hospital", "coords": [26.8, 82.7] }
  ],
  "settlements": [
    {
      "id": "180637",                  // Census 2011 village code (string) or OSM node id (number)
      "name": "Khiri Ghat",
      "type": "village",               // city | town | village | hamlet | isolated_dwelling
      "source": "census2011",          // "census2011" | "osm"
      "coords": [26.786, 82.719],
      "population": 4287,              // Census 2011; null for OSM towns/cities
      "subdistrict": "Basti",          // Census subdistrict (tehsil); null for OSM
      "nearest_health": {
        "name": "CHC Basti", "type": "hospital",
        "distance_m": 320,             // straight-line metres
        "road_distance_m": 650,        // approximate road-graph metres; null if unreachable
        "coords": [26.789, 82.722]
      },
      "nearest_road": {
        "ref": "NH27", "grade": "trunk",
        "distance_m": 410,             // straight-line metres to nearest sampled arterial point
        "coords": [26.783, 82.716]
      }
    }
  ],
  "_links": { "state": "…", "national": "…", "districts_geojson": "…" }
}
```

Every settlement is **named** (107,109 Census 2011 villages + 368 OSM cities/towns). Settlements are sorted by
name. `nearest_health.distance_m` searches all mapped facilities, including ones just across the state border.

### Analytics object

```jsonc
{
  "settlements": 3215,
  "health": {                       // straight-line
    "avg_km": 3.44, "median_km": 3.03, "p95_km": 7.1,
    "pct_within_2km": 26.1, "pct_within_5km": 87.4, "pct_within_10km": 99.1,
    "beyond_5km": 405, "beyond_10km": 29
  },
  "health_road": {                  // approximate OSM road graph
    "settlements": 3214, "avg_km": 6.1, "median_km": 5.49, "p95_km": 13.2,
    "pct_within_2km": 8.1, "pct_within_5km": 44.9, "pct_within_10km": 88.0, "beyond_5km": 1772
  },
  "roads": { /* avg_km, median_km, p95_km, pct_within_2km, pct_within_5km, beyond_5km */ },
  "population_total": 2229312,
  "population_weighted": {
    "health":      { "population": 2229312, "avg_km": 3.2, "pct_within_2km": 30.1, "pct_within_5km": 88.5, "pct_within_10km": 99.2 },
    "health_road": { "population": 2229312, "avg_km": 5.7, "pct_within_2km": 9.0, "pct_within_5km": 47.9, "pct_within_10km": 90.1 },
    "road":        { "population": 2229312, "avg_km": 2.8, "pct_within_2km": 48.0, "pct_within_5km": 82.0 }
  },
  "by_type": { "city": 2, "town": 8, "village": 3205 },
  "by_source": { "census2011": 3213, "osm": 2 },
  "named_settlements": 3215
}
```
All percentages are 0–100 (1 decimal), distances rounded to 2 decimals. Population-weighted stats use Census 2011
village populations; OSM towns have no weight.

## 4. `states/{state_slug}/settlements.json` (compact index)

```jsonc
{
  "settlements": [
    ["180637", "Khiri Ghat", 26.786, 82.719, "village", "basti", 320, 650, 410, 4287]
  ]
}
```
Row: `[id, name, lat, lon, type, district_slug, health_distance_m, health_road_distance_m, road_distance_m, population]`
(`health_road_distance_m` and `population` may be `null`). Sorted by `(district_slug, name)`. 9.1 MB raw
(≈2.5 MB gzip on CDN); the SDK downloads it once per session and caches it in memory.

## 5. GeoJSON layers

- `geo/uttar_pradesh_districts.geojson` — properties: `name`, `slug`, `osm`, `lgd_code`, `wikidata`,
  `centroid` `[lon,lat]`, `settlements`, `population`, `health_facilities`, `median_health_km`,
  `pct_within_5km_health`, `median_health_road_km`, `median_road_km`, `pct_within_5km_road`,
  `pct_population_within_5km_health`.
- `geo/uttar_pradesh_health_facilities.geojson` — point features: `osm`, `name`, `type`
  (`hospital`, `clinic`, `doctor`, `health_post`, `health_centre`, `health_facility`), `district_slug`.
  Facility definition: OSM `amenity=hospital|clinic|doctors|health_post` or
  `healthcare=hospital|clinic|doctor|health_post|centre|health_centre|yes` — nodes and way areas, deduplicated
  (same normalised name within 120 m). Pharmacies, labs, dentists, alternative medicine excluded.
- `geo/uttar_pradesh_arterial_roads.geojson` — line features: `osm` (`way/<id>`), `ref`, `name`, `grade`
  (`motorway`, `trunk`, `primary`, `secondary`).

## 6. Method

1. Settlements: Census 2011 village points (`Census_Villages.parquet`, CC0) matched to our 75 districts by
   `DT_LGD` LGD code + OSM named cities/towns. 107,477 settlements, all named.
2. Boundaries/facilities/roads: Geofabrik `india-261228.osm.pbf`.
3. Straight-line distance: haversine to nearest mapped health facility point (nodes + area centroids).
4. Road distance: OSM drivable graph (motorway, trunk, primary, secondary, tertiary, unclassified,
   residential, living_street, road + `_link`), one-way respected; facility and settlement snapped to nearest
   road node; reversed multi-source Dijkstra from facilities. Turn restrictions ignored; graph restricted to
   the UP bounding region (includes neighbouring border roads). Unreachable pairs (~0.4%) → `null`.
5. Nearest arterial road: vertices + ≤200 m interpolated points.
6. Aggregates: unweighted + population-weighted, per district and state.

### Known limits

- Road distance is an **approximation** (snapping, no turn restrictions, excludes minor tracks/service roads).
  Not for emergency dispatch/navigation.
- Health facilities are OSM-mapped, not the official PHC/CHC registry; no beds/hours/emergency/public flag.
- Census 2011 villages are 2011-vintage; coordinates approximate; uninhabited villages (population 0) kept.
- Coverage is Uttar Pradesh only in v2.1.0.
- `findDistrict` uses simplified district GeoJSON (±~40 m boundary tolerance).

## 7. SDK mapping

| JS (`sdk/index.js`) | Python (`sdk/python/openmapindia`) | Endpoint |
| :--- | :--- | :--- |
| `getIndex()` | `get_index()` | `india.json` |
| `getManifest()` | `get_manifest()` | `manifest.json` |
| `getFreshness()` | `get_freshness()` | derived from `india.json` |
| `getState(slug)` | `get_state(slug)` | `states/{slug}.json` |
| `getDistrict(slug)` | `get_district(slug)` | `districts/uttar_pradesh/{slug}.json` |
| `listDistricts()` | `list_districts()` | state dossier |
| `searchDistricts(q)` | `search_districts(q)` | filtered state district rows |
| `getDistrictsGeoJSON()` | `get_districts_geojson()` | `geo/uttar_pradesh_districts.geojson` |
| `getHealthFacilitiesGeoJSON()` | `get_health_facilities_geojson()` | `geo/uttar_pradesh_health_facilities.geojson` |
| `getArterialRoadsGeoJSON()` | `get_arterial_roads_geojson()` | `geo/uttar_pradesh_arterial_roads.geojson` |
| `getSettlementsIndex()` | `get_settlements_index()` | `states/uttar_pradesh/settlements.json` |
| `searchSettlements(q, {districtSlug})` | `search_settlements(q, district_slug)` | client-side over index |
| `findNearestSettlement(lat, lon)` | `find_nearest_settlement(lat, lon)` | client-side over index |
| `findSettlementsNear(lat, lon, radiusKm)` | `find_settlements_near(lat, lon, radius_km)` | client-side over index |
| `findSettlementsInBBox(minLat, minLon, maxLat, maxLon)` | `find_settlements_in_bbox(...)` | client-side over index |
| `underservedSettlements({minHealthKm, metric:'straight'\|'road', districtSlug})` | `underserved_settlements(min_health_km, metric='straight'\|'road')` | client-side over index |
| `findSettlement(nameOrId, districtSlug)` | `find_settlement(name_or_id, district_slug)` | district package |
| `findDistrict(lat, lon)` | `find_district(lat, lon)` | client-side point-in-polygon over districts GeoJSON |

Widget: `<openmapindia-district slug="basti">` from `sdk/widget.js` (attributes `slug`, `base-url`, `accent`,
`no-attribution`).
