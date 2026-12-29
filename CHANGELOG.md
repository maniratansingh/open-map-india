# Changelog

## 2.1.0 — Uttar Pradesh rural access, deepened

- **Settlements:** replaced unnamed OSM hamlets with **107,109 Census 2011 villages** (name, population,
  subdistrict, Census code, LGD district match) + 368 OSM cities/towns → **107,477 named settlements**
  covering 157.9M people.
- **Road distance:** new approximate **road-graph distance** to the nearest mapped health facility for every
  settlement (`nearest_health.road_distance_m`, `analytics.health_road`), computed with multi-source Dijkstra
  on an OSM drivable-road graph (51.6M directed edges, 25.2M nodes, one-way respected, node snapping).
- **Population weighting:** `analytics.population_weighted` (health straight, health by road, arterial road)
  and per-settlement `population`; UI distribution toggle between villages and people.
- **Rankings recomputed** on full village coverage: Sonbhadra, Lalitpur, Pilibhit, Balrampur, Hamirpur are
  the most isolated districts by median distance.
- **SDK 2.1.0 (JS + Python):** `findSettlementsInBBox`, `getFreshness`, `underservedSettlements({metric:'road'})`,
  new index columns (`healthRoadDistanceM`, `population`), `py.typed`, updated TypeScript declarations.
- **JSON Schema** contracts in `schema/` + validation; **ODbL_GUIDE.md**, **CHANGELOG.md**, release data bundle.
- **New UI:** road/population tiles, villages/people distribution toggle, population strip, **Inspect a point**
  map tool (click map → SDK reverse geocode → nearest village + distances), **live SDK playground** (lat/lon),
  embeddable `<openmapindia-district>` widget, `examples/widget.html`, refreshed map labels & dark mode.
- **Automation:** monthly `refresh-dataset` workflow (Geofabrik + Census → PR); CI validates schemas and the
  committed frontend build.

## 2.0.2 — May UI polish pass

- Statistic card tiles with `IconTile` slots and spring delta arrows (`invertDelta`).
- May UI motion: FLIP list reorder/fade (`motion.snapshot/play`), spring entrances, press feedback on map
  chips, count-up stats, `Kbd /` shortcut, Skeleton loaders, `Pagination compact`, `Accordion` code snippets.
- Map: fullscreen + scale controls, upper-case district labels, `Tooltip` hints, theme-aware ramps.
- Bundle split: `maplibre`, `may-ui`, `react` chunks.

## 2.0.1 — May UI atlas & docs

- New React 19 + May UI (private fork vendored at `site/vendor/`) + MapLibre frontend, light/dark themes,
  district combobox, report cards, rankings, code snippets, copy toasts.
- Built assets committed to `ui/` + root `index.html`; CI rebuilds and diffs.

## 2.0.0 — Rebuild as an Uttar Pradesh dependency

- Purged stale 594-district dataset, buggy centroid assignment, fake navigation/routing and overclaiming docs.
- Fresh Geofabrik 2026-12-28 extract: 75 districts with LGD codes, point-in-polygon assignment, health
  facilities (nodes + areas, deduped), arterial roads, honest straight-line distances.
- Static API (`api/v1`), zero-dependency JS/Python SDKs on jsDelivr, examples, tests, CI,
  MIT code + ODbL data.

## 1.x — Legacy

- Original all-India proof of concept (594 districts, 373,988 settlement points). Superseded; removed from
  `main` in 2.0.0.
