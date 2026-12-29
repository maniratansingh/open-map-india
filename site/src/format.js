export const API = 'api/v1';
export const STATE = 'uttar_pradesh';
export const VERSION = '2.1.0';

export const BASEMAP = {
  light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
};

// Must mirror the backend rules: <=2 km, 2–5 km, 5–10 km, >10 km.
export const BUCKETS = [
  { key: 'le2', label: '≤ 2 km', short: '≤2 km', max: 2000, color: '#15803d' },
  { key: '2to5', label: '2–5 km', short: '2–5 km', max: 5000, color: '#ca8a04' },
  { key: '5to10', label: '5–10 km', short: '5–10 km', max: 10000, color: '#ea580c' },
  { key: 'gt10', label: '> 10 km', short: '>10 km', max: Infinity, color: '#b91c1c' },
];

export const FACILITY_COLOR = '#0f766e';
export const ROAD_LINE_COLOR = '#2563eb';
export const HEALTH_LINE_COLOR = '#dc2626';

export const fmtInt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-IN'));

/** Indian short population format: 1.26 M (10 lakh) → "12.6 L", 15.79 crore → "15.8 Cr". */
export function fmtPopShort(n) {
  if (n == null) return '—';
  if (n >= 1e7) return `${(n / 1e7).toFixed(1)} Cr`;
  if (n >= 1e5) return `${(n / 1e5).toFixed(1)} L`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}
export const fmtKm = (km, digits = 1) =>
  km == null || Number.isNaN(Number(km)) ? '—' : `${Number(km).toFixed(digits)} km`;
export const fmtMetersAsKm = (m, digits = 1) =>
  m == null ? '—' : `${(Number(m) / 1000).toFixed(digits)} km`;

export function bucketIndex(meters) {
  for (let i = 0; i < BUCKETS.length; i += 1) {
    if (meters <= BUCKETS[i].max) return i;
  }
  return BUCKETS.length - 1;
}

export function bucketColor(meters) {
  return BUCKETS[bucketIndex(meters)].color;
}

export function inBucket(mode, meters) {
  if (mode === 'all') return true;
  const idx = BUCKETS.findIndex((b) => b.key === mode);
  if (idx < 0) return true;
  const lower = idx === 0 ? -Infinity : BUCKETS[idx - 1].max;
  return meters > lower && meters <= BUCKETS[idx].max;
}

export function settlementLabel(s) {
  return s?.name ? s.name : `Unnamed ${s?.type || 'settlement'}`;
}

export function settlementSourceLabel(s) {
  if (s?.source === 'census2011') {
    return `Census 2011 village${s.population != null ? ` · population ${fmtInt(s.population)}` : ''}${s.subdistrict ? ` · ${s.subdistrict}` : ''}`;
  }
  return `OpenStreetMap ${s?.type || 'place'}`;
}

export function titleCaseSlug(slug) {
  return String(slug || '')
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function rankOfDistrict(state, slug) {
  if (!state) return null;
  const i = state.rankings.most_isolated_districts.findIndex((d) => d.slug === slug);
  return i >= 0 ? i + 1 : null;
}

/** Rank of a district among every district in the state by median health distance (1 = most isolated). */
export function rankAmongAll(state, slug) {
  if (!state) return null;
  const rows = state.districts
    .slice()
    .sort((a, b) => (b.health.median_km || 0) - (a.health.median_km || 0));
  const i = rows.findIndex((d) => d.slug === slug);
  return i >= 0 ? i + 1 : null;
}
