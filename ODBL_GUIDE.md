# Using the data — plain-English licence guide

Short version: **use it, ship it, sell with it, cache it, remix it — just credit OpenStreetMap (and Census of India)
and keep any modified OSM-derived database open under ODbL.** This is a friendly summary, not legal advice.

## What is licensed how

| Part | Licence | What it covers |
| :--- | :--- | :--- |
| OSM-derived data | **ODbL 1.0** | settlements' nearest-facility/road distances, health facilities, arterial roads, district boundaries, district/state analytics, `REPORT.md` |
| Census 2011 village points | **CC0 1.0** | village names, population, subdistrict, Census codes, coordinates (public-domain dedication) |
| Code | **MIT** | `sdk/`, `site/`, `scripts/`, widget, examples, pipeline |

Mixed files (`api/v1/**`) contain both; treat the OSM-derived parts under ODbL.

## You CAN (no permission, no fee, no key needed)

- Use the API/SDK/widget in **commercial and non-commercial** products, dashboards, research, journalism, NGOs.
- **Cache, mirror, bundle and redistribute** the files (that is the point of a static API).
- Build maps, reports, apps and **Produced Works** from it — you only owe attribution.
- Combine it with your own data (your routes, patients, facilities, sales territories…).
- Use Census-only facts (village name, population, code) freely under CC0.

## You MUST

1. **Attribute OpenStreetMap** wherever the data is shown or redistributed:
   `© OpenStreetMap contributors — data under the Open Database License (ODbL)` with a link to
   <https://www.openstreetmap.org/copyright>.
   Keep it visible in map corners, app about screens, report footnotes, notebook headers.
2. **Share-alike for the database:** if you **publicly distribute a modified or augmented OSM-derived database**
   (e.g. you fix facility locations and publish the dataset), you must offer that database under ODbL.
   Internal use and Produced Works (maps, charts, app UI) are **not** derivative databases — no share-alike needed.
3. **Keep notices intact** — do not remove `NOTICE.md`/attribution when redistributing the files.

## You MUST NOT

- Claim the data is your own original creation or restrict others from using the OSM-derived database.
- Apply DRM / technical restrictions to the database or demand exclusive rights over it.
- Use OSM **tile servers** (`tile.openstreetmap.org`) for bulk/offline downloading — this repo does not do that and
  neither should your app.

## Copy-paste attribution

```html
<span>© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors ·
data under <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a> ·
Census of India 2011 (CC0) · <a href="https://github.com/maniratansingh/open-map-india">OpenMapIndia</a></span>
```

## Data disclaimers (not licence terms, but important)

- Road distances are approximate shortest paths on an OSM drivable-road graph with node snapping — **not**
  navigation, ETA, or an emergency-dispatch service.
- Health facilities are OSM-mapped facilities, not an official PHC/CHC registry. Firmware might be missing;
  distances are a screening signal.
- Census figures are 2011 vintage; village coordinates are approximate.

Questions about activating ODbL for a derived database? Open an issue on GitHub.
