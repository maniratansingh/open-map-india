# Notice, attribution and data licences

## Code

Source code in this repository (`site/`, `sdk/`, `scripts/`, `examples/`, built `ui/` and `index.html`) is
licensed under the **MIT License** — see [LICENSE](LICENSE).

## Data

### OpenStreetMap-derived data (ODbL 1.0)

Everything in `api/`, `REPORT.md` and map layers derived from OpenStreetMap is distributed under the
**Open Database License (ODbL) 1.0** — https://opendatacommons.org/licenses/odbl/1-0/.

Required attribution:

> © OpenStreetMap contributors — data available under the Open Database License (ODbL).

- OpenStreetMap copyright: https://www.openstreetmap.org/copyright
- OSM attribution guidelines: https://osmfoundation.org/wiki/Licence/Attribution_Guidelines

### Census 2011 village points (CC0 1.0)

Settlement names, populations, subdistricts, census codes and coordinates for villages come from the
**Census of India 2011** village boundary/point dataset, retrieved via India Geodata's `Census_Villages.parquet`
(https://yashveeeeeeer.github.io/india-geodata/datasets/census-2011/ — non-SHRUG datasets in that
compilation are released under **CC0 1.0**, public domain dedication; source data © Registrar General &
Census Commissioner, India). Recommended courtesy citation:
"Village points: Census of India 2011 (via India Geodata, CC0)."

### Data sources

| Item | Source | Licence | Snapshot |
| :--- | :--- | :--- | :--- |
| Raw OSM extract | Geofabrik `india-261228.osm.pbf` — https://download.geofabrik.de/asia/india/ | ODbL | 2026-12-28 |
| District boundaries | OSM administrative relations (`admin_level=4` state, `admin_level=5` districts) | ODbL | 2026-12-28 |
| OSM cities/towns | OSM `place=city\|town` nodes | ODbL | 2026-12-28 |
| Village points, names, population, subdistrict, Census codes | Census of India 2011 `Census_Villages.parquet` via India Geodata | CC0 1.0 | 2011 |
| Health facilities | OSM `amenity=hospital/clinic/doctors/health_post` + `healthcare=hospital/clinic/doctor/health_post/centre/health_centre/yes` (nodes + way areas, deduplicated) | ODbL | 2026-12-28 |
| Arterial roads | OSM `highway=motorway/trunk/primary/secondary` ways | ODbL | 2026-12-28 |
| Drivable road graph (road distances) | OSM drivable ways in the UP bounding region (motorway → residential/living street/road + links) | ODbL | 2026-12-28 |

### What is derived (and what is not)

- **Straight-line distances** are haversine metres from each settlement point to the nearest mapped facility
  point / arterial-road geometry.
- **Road distances** are an **approximation**: shortest path on an OSM drivable-road graph with facility and
  settlement snapped to the nearest road node; turn restrictions ignored; minor tracks/service roads excluded;
  ~0.4% of settlements unreachable (`null`). Not navigation, not an ETA, not for emergency dispatch.
- **Health facilities are mapped OSM facilities**, not an official PHC/CHC registry; no beds, hours,
  emergency status or public/private flag. A missing mapped facility inflates distance.
- **Population weighting** uses Census 2011 village populations; OSM city/town points carry no weight.
- Vote/emergency/navigation/medical decisions should not rely on this dataset alone. It is provided
  **"as is", without warranty of any kind**, express or implied.

## Attribution snippet

```html
© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors ·
data under <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a> ·
Census of India 2011 (CC0) · <a href="https://github.com/maniratansingh/open-map-india">OpenMapIndia</a>
```

See also [ODBL_GUIDE.md](ODBL_GUIDE.md) for plain-English obligations.
