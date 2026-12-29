export declare const SDK_VERSION: string;
export declare const DEFAULT_BASE_URL: string;
export declare const DEFAULT_STATE: string;

export interface OpenMapIndiaOptions {
  /** Base URL of the api/v1 directory. Defaults to the jsDelivr mirror of the repo. */
  baseUrl?: string;
  /** Custom fetch implementation (defaults to globalThis.fetch). */
  fetch?: typeof fetch;
}

export interface LicenseInfo {
  data: string;
  code: string;
}

export interface CoverageInfo {
  states: string[];
  state_names: string[];
  note: string;
}

export interface Stats {
  states: number;
  districts: number;
  settlements: number;
  named_settlements: number;
  census_villages: number;
  osm_places: number;
  population: number;
  health_facilities: number;
  arterial_road_ways: number;
}

export interface DistanceStats {
  avg_km: number | null;
  median_km: number | null;
  p95_km?: number | null;
  pct_within_2km: number | null;
  pct_within_5km: number | null;
  pct_within_10km?: number | null;
  beyond_5km: number;
  beyond_10km?: number;
}

export interface RoadHealthStats {
  note?: string;
  settlements: number;
  avg_km: number | null;
  median_km: number | null;
  p95_km: number | null;
  pct_within_2km: number | null;
  pct_within_5km: number | null;
  pct_within_10km: number | null;
  beyond_5km: number;
}

export interface WeightedDistanceStats {
  population: number;
  avg_km: number;
  pct_within_2km: number;
  pct_within_5km: number;
  pct_within_10km: number;
}

export interface PopulationWeighted {
  health: WeightedDistanceStats | null;
  health_road: WeightedDistanceStats | null;
  road: WeightedDistanceStats | null;
}

export interface Analytics {
  settlements: number;
  health: DistanceStats;
  health_road: RoadHealthStats;
  roads: DistanceStats;
  population_total: number;
  population_weighted: PopulationWeighted;
  by_type?: Record<string, number>;
  by_source?: Record<string, number>;
  named_settlements?: number;
}

export interface IndiaIndex {
  project: string;
  version: string;
  snapshot: string;
  data_source: string;
  license: LicenseInfo;
  coverage: CoverageInfo;
  stats: Stats;
  scope: string;
  analytics: Analytics;
  states: Array<{
    state: string;
    state_slug: string;
    iso: string;
    coverage: string;
    districts: number;
    settlements: number;
    named_settlements: number;
    population: number;
    analytics: Analytics;
    _ref: string;
  }>;
  endpoints: Record<string, string>;
}

export interface Freshness {
  snapshot: string;
  version: string;
  ageDays: number | null;
}

export interface DistrictSummary {
  name: string;
  slug: string;
  lgd_code: string;
  centroid: [number, number];
  bbox: [number, number, number, number];
  settlements: number;
  named_settlements: number;
  census_villages: number;
  osm_places: number;
  population: number;
  health_facilities: number;
  health: DistanceStats;
  health_road: RoadHealthStats;
  roads: DistanceStats;
  population_weighted: PopulationWeighted;
}

export interface DistrictBrief {
  name: string;
  slug: string;
  settlements: number;
  population: number;
  median_health_km: number | null;
  pct_within_5km_health: number | null;
  median_health_road_km: number | null;
  pct_population_within_5km_health: number | null;
  pct_population_within_5km_health_road: number | null;
  median_road_km: number | null;
  pct_within_5km_road: number | null;
}

export interface StateDossier {
  project: string;
  version: string;
  snapshot: string;
  state: string;
  state_slug: string;
  iso: string;
  osm: string;
  sources: Record<string, string>;
  centroid: [number, number];
  bbox: [number, number, number, number];
  settlement_count: number;
  named_settlement_count: number;
  census_village_count: number;
  population: number;
  health_facility_count: number;
  arterial_road_way_count: number;
  analytics: Analytics;
  districts: DistrictSummary[];
  rankings: {
    most_isolated_districts: DistrictBrief[];
    best_served_districts: DistrictBrief[];
  };
  _links: Record<string, unknown>;
}

export interface NearestHealth {
  name: string;
  type: string;
  /** Straight-line metres to the facility point. */
  distance_m: number;
  /** Approximate road-graph metres (OSM drivable roads, node snapping); null if unreachable. */
  road_distance_m: number | null;
  coords: [number, number];
}

export interface NearestRoad {
  ref: string;
  grade: string;
  distance_m: number;
  coords: [number, number];
}

export interface Settlement {
  /** Census 2011 village code (string) for villages; OSM node id (number) for cities/towns. */
  id: string | number;
  name: string;
  type: "city" | "town" | "village" | "hamlet" | "isolated_dwelling";
  source: "census2011" | "osm";
  coords: [number, number];
  /** Census 2011 population for villages; null for OSM cities/towns. */
  population: number | null;
  subdistrict: string | null;
  nearest_health: NearestHealth;
  nearest_road: NearestRoad;
}

export interface HealthFacility {
  osm: string;
  name: string;
  type: string;
  coords: [number, number];
}

export interface DistrictPackage {
  project: string;
  version: string;
  snapshot: string;
  state: string;
  state_slug: string;
  district: string;
  district_slug: string;
  osm: string;
  lgd_code: string;
  wikidata: string;
  centroid: [number, number];
  bbox: [number, number, number, number];
  settlement_count: number;
  named_settlement_count: number;
  census_village_count: number;
  population: number;
  health_facility_count: number;
  analytics: Analytics;
  health_facilities: HealthFacility[];
  settlements: Settlement[];
}

export interface SettlementIndexRow {
  id: string | number;
  name: string;
  lat: number;
  lon: number;
  type: string;
  districtSlug: string;
  healthDistanceM: number;
  /** Approximate road-graph metres to nearest health facility; null if unreachable. */
  healthRoadDistanceM: number | null;
  roadDistanceM: number;
  /** Census 2011 population (null for OSM cities/towns). */
  population: number | null;
}

export interface NearestSettlement extends SettlementIndexRow {
  distanceM: number;
  distanceKm: number;
}

export interface DistrictSearchRow {
  slug: string;
  name: string;
  lgd_code: string;
  population: number | null;
  centroid: [number, number];
  settlements: number;
  median_health_km: number | null;
  median_health_road_km: number | null;
  pct_within_5km_health: number | null;
  pct_population_within_5km_health: number | null;
  median_road_km: number | null;
  pct_within_5km_road: number | null;
}

export declare function distanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number;

export declare class OpenMapIndia {
  baseUrl: string;
  constructor(options?: string | OpenMapIndiaOptions);
  getIndex(): Promise<IndiaIndex>;
  getManifest(): Promise<Record<string, unknown>>;
  getSearchIndex(): Promise<Array<Record<string, unknown>>>;
  getFreshness(): Promise<Freshness>;
  getState(stateSlug?: string): Promise<StateDossier>;
  getDistrict(
    districtSlug: string,
    options?: string | { stateSlug?: string }
  ): Promise<DistrictPackage>;
  listDistricts(stateSlug?: string): Promise<DistrictSummary[]>;
  searchDistricts(query: string, options?: { stateSlug?: string }): Promise<DistrictSearchRow[]>;
  getDistrictsGeoJSON(stateSlug?: string): Promise<GeoJSON.FeatureCollection>;
  getHealthFacilitiesGeoJSON(stateSlug?: string): Promise<GeoJSON.FeatureCollection>;
  getArterialRoadsGeoJSON(stateSlug?: string): Promise<GeoJSON.FeatureCollection>;
  getSettlementsIndex(stateSlug?: string): Promise<SettlementIndexRow[]>;
  searchSettlements(
    query: string,
    options?: { stateSlug?: string; districtSlug?: string; limit?: number }
  ): Promise<SettlementIndexRow[]>;
  findNearestSettlement(
    lat: number,
    lon: number,
    options?: { stateSlug?: string; maxKm?: number; namedOnly?: boolean }
  ): Promise<NearestSettlement | null>;
  findSettlement(
    nameOrId: string | number,
    districtSlug: string,
    options?: string | { stateSlug?: string }
  ): Promise<Settlement | null>;
  findSettlementsNear(
    lat: number,
    lon: number,
    radiusKm?: number,
    options?: { stateSlug?: string; limit?: number }
  ): Promise<Array<SettlementIndexRow & { distanceM: number; distanceKm: number }>>;
  findSettlementsInBBox(
    minLat: number,
    minLon: number,
    maxLat: number,
    maxLon: number,
    options?: { stateSlug?: string; districtSlug?: string; limit?: number }
  ): Promise<SettlementIndexRow[]>;
  underservedSettlements(options?: {
    stateSlug?: string;
    districtSlug?: string;
    minHealthKm?: number;
    metric?: "straight" | "road";
    namedOnly?: boolean;
    limit?: number;
  }): Promise<Array<SettlementIndexRow & { metricDistanceM: number }>>;
  findDistrict(
    lat: number,
    lon: number,
    options?: { stateSlug?: string }
  ): Promise<Record<string, unknown> | null>;
}

export default OpenMapIndia;
