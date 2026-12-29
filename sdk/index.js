/**
 * OpenMapIndia — zero-dependency JavaScript SDK (browser + Node 18+). v2.1.0
 *
 *   import { OpenMapIndia } from "https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@main/sdk/index.js";
 *   const omi = new OpenMapIndia();
 *   const basti = await omi.getDistrict("basti");
 *   const nearest = await omi.findNearestSettlement(26.85, 82.85);
 *
 * Default data source: jsDelivr CDN mirror of the GitHub repository.
 * Pass { baseUrl } to point at a self-hosted copy or a pinned release tag.
 */
export const DEFAULT_BASE_URL =
  "https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@main/api/v1";
export const DEFAULT_STATE = "uttar_pradesh";
export const SDK_VERSION = "2.1.0";

const EARTH_R = 6371008.8;

function rad(d) {
  return (d * Math.PI) / 180;
}

/** Great-circle (haversine) distance in metres between two WGS84 points. */
export function distanceMeters(lat1, lon1, lat2, lon2) {
  const p1 = rad(lat1);
  const p2 = rad(lat2);
  const dp = rad(lat2 - lat1);
  const dl = rad(lon2 - lon1);
  const a =
    Math.sin(dp / 2) * Math.sin(dp / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export class OpenMapIndia {
  /**
   * @param {string | { baseUrl?: string, fetch?: typeof fetch }} [options]
   */
  constructor(options = {}) {
    if (typeof options === "string") options = { baseUrl: options };
    this.baseUrl = String(options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
    this._fetch = options.fetch || ((...args) => globalThis.fetch(...args));
    this._cache = new Map();
    this._derived = new Map();
  }

  async _json(path) {
    if (this._cache.has(path)) return this._cache.get(path);
    const url = `${this.baseUrl}/${path}`;
    const res = await this._fetch(url);
    if (!res.ok) {
      throw new Error(`OpenMapIndia: ${res.status} ${res.statusText} — ${url}`);
    }
    const data = await res.json();
    this._cache.set(path, data);
    return data;
  }

  // ---------------------------------------------------------------- metadata
  /** National/coverage summary (`india.json`). */
  getIndex() {
    return this._json("india.json");
  }

  /** File manifest with sizes and snapshot metadata (`manifest.json`). */
  getManifest() {
    return this._json("manifest.json");
  }

  /** District search index (`search_index.json`). */
  getSearchIndex() {
    return this._json("search_index.json");
  }

  /** Snapshot age helper: { snapshot, version, ageDays }. */
  async getFreshness() {
    const index = await this.getIndex();
    const ts = Date.parse(`${index.snapshot}T00:00:00Z`);
    const ageDays = Number.isFinite(ts)
      ? Math.max(0, Math.floor((Date.now() - ts) / 86400000))
      : null;
    return { snapshot: index.snapshot, version: index.version, ageDays };
  }

  // ------------------------------------------------------- states & districts
  /** State dossier with district list, rankings and analytics. */
  getState(stateSlug = DEFAULT_STATE) {
    return this._json(`states/${stateSlug}.json`);
  }

  /** Full district package: analytics, health facilities and settlements. */
  getDistrict(districtSlug, options = {}) {
    const stateSlug =
      typeof options === "string" ? options : options.stateSlug || DEFAULT_STATE;
    return this._json(`districts/${stateSlug}/${districtSlug}.json`);
  }

  /** Districts of a state (sorted by name). */
  async listDistricts(stateSlug = DEFAULT_STATE) {
    const state = await this.getState(stateSlug);
    return state.districts;
  }

  /** Case-insensitive district search by name or slug. */
  async searchDistricts(query, options = {}) {
    const stateSlug = options.stateSlug || DEFAULT_STATE;
    const q = String(query || "").trim().toLowerCase();
    const rows = (await this.listDistricts(stateSlug)).map((d) => ({
      slug: d.slug,
      name: d.name,
      lgd_code: d.lgd_code,
      population: d.population ?? null,
      centroid: d.centroid,
      settlements: d.settlements,
      median_health_km: d.health.median_km,
      median_health_road_km: d.health_road?.median_km ?? null,
      pct_within_5km_health: d.health.pct_within_5km,
      pct_population_within_5km_health:
        d.population_weighted?.health?.pct_within_5km ?? null,
      median_road_km: d.roads.median_km,
      pct_within_5km_road: d.roads.pct_within_5km,
    }));
    if (!q) return rows;
    return rows.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.slug.includes(q) ||
        String(d.lgd_code) === q
    );
  }

  // ------------------------------------------------------------------ GeoJSON
  getDistrictsGeoJSON(stateSlug = DEFAULT_STATE) {
    return this._json(`geo/${stateSlug}_districts.geojson`);
  }

  getHealthFacilitiesGeoJSON(stateSlug = DEFAULT_STATE) {
    return this._json(`geo/${stateSlug}_health_facilities.geojson`);
  }

  getArterialRoadsGeoJSON(stateSlug = DEFAULT_STATE) {
    return this._json(`geo/${stateSlug}_arterial_roads.geojson`);
  }

  // ------------------------------------------------------ settlement gazetteer
  /**
   * Compact state-wide settlement index (loaded once, cached in memory):
   * { id, name, lat, lon, type, districtSlug, healthDistanceM,
   *   healthRoadDistanceM, roadDistanceM, population }
   */
  async getSettlementsIndex(stateSlug = DEFAULT_STATE) {
    const key = `settlements:${stateSlug}`;
    if (!this._derived.has(key)) {
      const raw = await this._json(`states/${stateSlug}/settlements.json`);
      const rows = raw.settlements.map(
        ([id, name, lat, lon, type, districtSlug, healthDistanceM, healthRoadDistanceM, roadDistanceM, population]) => ({
          id,
          name,
          lat,
          lon,
          type,
          districtSlug,
          healthDistanceM,
          healthRoadDistanceM,
          roadDistanceM,
          population: population ?? null,
        })
      );
      this._derived.set(key, rows);
    }
    return this._derived.get(key);
  }

  /** Substring search over settlement names (optionally within one district). */
  async searchSettlements(query, options = {}) {
    const stateSlug = options.stateSlug || DEFAULT_STATE;
    const districtSlug = options.districtSlug || null;
    const limit = options.limit ?? 25;
    const q = String(query || "").trim().toLowerCase();
    const index = await this.getSettlementsIndex(stateSlug);
    const prefix = [];
    const contains = [];
    for (const s of index) {
      if (!s.name) continue;
      if (districtSlug && s.districtSlug !== districtSlug) continue;
      if (!q || s.name.toLowerCase().startsWith(q)) {
        prefix.push(s);
      } else if (s.name.toLowerCase().includes(q)) {
        contains.push(s);
      }
      if (prefix.length >= limit) break;
    }
    return [...prefix, ...contains].slice(0, limit);
  }

  /**
   * Nearest settlement to a WGS84 coordinate (reverse lookup across the state).
   * All published settlements are named (Census 2011 villages + OSM towns);
   * `namedOnly` is kept for backwards compatibility.
   */
  async findNearestSettlement(lat, lon, options = {}) {
    const stateSlug = options.stateSlug || DEFAULT_STATE;
    const index = await this.getSettlementsIndex(stateSlug);
    let best = null;
    let bestD = Infinity;
    for (const s of index) {
      const d = distanceMeters(lat, lon, s.lat, s.lon);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    if (!best) return null;
    if (options.maxKm != null && bestD > options.maxKm * 1000) return null;
    return {
      ...best,
      distanceM: Math.round(bestD),
      distanceKm: Math.round(bestD / 10) / 100,
    };
  }

  /** Find a settlement inside one district by id or exact name (case-insensitive). */
  async findSettlement(nameOrId, districtSlug, options = {}) {
    const district = await this.getDistrict(districtSlug, options);
    const q = String(nameOrId).trim();
    const ql = q.toLowerCase();
    return (
      district.settlements.find(
        (s) => String(s.id) === q || s.name.toLowerCase() === ql
      ) || null
    );
  }

  /**
   * Settlements within a radius (straight-line) of a point, nearest first.
   * Runs entirely client-side over the compact settlement index — no geocoder.
   */
  async findSettlementsNear(lat, lon, radiusKm = 5, options = {}) {
    const stateSlug = options.stateSlug || DEFAULT_STATE;
    const limit = options.limit ?? 100;
    const maxM = radiusKm * 1000;
    const index = await this.getSettlementsIndex(stateSlug);
    const out = [];
    for (const s of index) {
      const d = distanceMeters(lat, lon, s.lat, s.lon);
      if (d <= maxM) {
        out.push({
          ...s,
          distanceM: Math.round(d),
          distanceKm: Math.round(d / 10) / 100,
        });
      }
    }
    out.sort((a, b) => a.distanceM - b.distanceM);
    return out.slice(0, limit);
  }

  /**
   * Settlements inside a lat/lon bounding box, optionally filtered by district.
   * Coordinates are WGS84 degrees: (minLat, minLon, maxLat, maxLon).
   */
  async findSettlementsInBBox(minLat, minLon, maxLat, maxLon, options = {}) {
    const stateSlug = options.stateSlug || DEFAULT_STATE;
    const districtSlug = options.districtSlug || null;
    const limit = options.limit ?? 500;
    const index = await this.getSettlementsIndex(stateSlug);
    const out = [];
    for (const s of index) {
      if (s.lat < minLat || s.lat > maxLat || s.lon < minLon || s.lon > maxLon) continue;
      if (districtSlug && s.districtSlug !== districtSlug) continue;
      out.push(s);
      if (out.length >= limit) break;
    }
    return out;
  }

  /**
   * Settlements farther than `minHealthKm` from the nearest mapped health
   * facility. metric: 'straight' (default) or 'road' (approximate road graph).
   */
  async underservedSettlements(options = {}) {
    const stateSlug = options.stateSlug || DEFAULT_STATE;
    const minM = (options.minHealthKm ?? 5) * 1000;
    const districtSlug = options.districtSlug || null;
    const metric = options.metric === "road" ? "road" : "straight";
    const limit = options.limit ?? 100;
    const index = await this.getSettlementsIndex(stateSlug);
    const out = [];
    for (const s of index) {
      if (districtSlug && s.districtSlug !== districtSlug) continue;
      const d = metric === "road" ? s.healthRoadDistanceM : s.healthDistanceM;
      if (d == null) continue;
      if (d >= minM) out.push({ ...s, metricDistanceM: d });
    }
    out.sort((a, b) => b.metricDistanceM - a.metricDistanceM);
    return out.slice(0, limit);
  }

  /**
   * Which district contains this coordinate? Uses the simplified district
   * GeoJSON boundaries (client-side point-in-polygon, no API call per lookup).
   * Boundary tolerance is roughly ±40 m (simplified GeoJSON).
   */
  async findDistrict(lat, lon, options = {}) {
    const stateSlug = options.stateSlug || DEFAULT_STATE;
    if (!this._derived.has(`districtPolys:${stateSlug}`)) {
      const fc = await this.getDistrictsGeoJSON(stateSlug);
      const polys = [];
      for (const f of fc.features) {
        const g = f.geometry;
        if (!g) continue;
        const list = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
        const bbox = ringBBox(list);
        polys.push({ props: f.properties, list, bbox });
      }
      this._derived.set(`districtPolys:${stateSlug}`, polys);
    }
    const polys = this._derived.get(`districtPolys:${stateSlug}`);
    for (const p of polys) {
      if (lon < p.bbox[0] || lon > p.bbox[2] || lat < p.bbox[1] || lat > p.bbox[3]) continue;
      for (const poly of p.list) {
        if (pointInPolygon(lon, lat, poly)) return p.props;
      }
    }
    return null;
  }
}

// ---- geometry helpers -------------------------------------------------------
function ringBBox(polygons) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of polygons) {
    for (const ring of poly) {
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return [minX, minY, maxX, maxY];
}

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lon, lat, polygon) {
  if (!polygon.length || !pointInRing(lon, lat, polygon[0])) return false;
  for (let i = 1; i < polygon.length; i++) {
    if (pointInRing(lon, lat, polygon[i])) return false;
  }
  return true;
}

export default OpenMapIndia;
