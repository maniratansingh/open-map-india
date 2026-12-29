import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { Card, Text, Tooltip, usePressFeedback } from '@adit_firdaus/may-ui';
import { IoLayersOutline, IoLocateOutline, IoLocationOutline } from 'react-icons/io5';
import { API, BASEMAP, BUCKETS, FACILITY_COLOR, STATE, bucketColor, fmtInt } from './format.js';

const EMPTY = { type: 'FeatureCollection', features: [] };

const L = {
  fill: 'districts-fill',
  outline: 'districts-line',
  labels: 'district-labels',
  roads: 'district-roads',
  health: 'district-health',
  settlements: 'district-settlements',
  straight: 'straight-lines',
  endpoints: 'line-endpoints',
  selected: 'selected-settlement',
  selectedLine: 'district-selected-line',
};

const LAYER_TOGGLES = [
  { key: 'settlements', label: 'Settlements', color: '#15803d', layer: L.settlements, hint: 'Mapped settlement dots for this district' },
  { key: 'health', label: 'Facilities', color: '#0f766e', layer: L.health, hint: 'Mapped health facilities in this district' },
  { key: 'roads', label: 'Roads', color: '#64748b', layer: L.roads, hint: 'Arterial roads (motorway · trunk · primary · secondary)' },
  { key: 'labels', label: 'Labels', color: '#9a3412', layer: L.labels, hint: 'District name labels' },
];

function LayerChip({ label, color, on, onClick, hint }) {
  const { pressProps } = usePressFeedback();
  return (
    <Tooltip label={hint} placement="bottom">
      <button
        type="button"
        className={`omi-layer-chip${on ? '' : ' is-off'}`}
        aria-pressed={on}
        onClick={onClick}
        {...pressProps}
      >
        <i style={{ background: color }} />
        {label}
      </button>
    </Tooltip>
  );
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Latest district rendered on the map (read by the async road loader).
let activeDistrict = null;

export default function MapView({
  themeMode,
  geo,
  stateMeta,
  districtData,
  viewKey,
  selectedSettlement,
  inspectMode,
  onToggleInspect,
  onPickPoint,
  onSelectDistrict,
  onSelectSettlement,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tipRef = useRef(null);
  const readyRef = useRef(false);
  const boundRef = useRef(false);
  const hoverRef = useRef(null);
  const geoRef = useRef(null);
  const stateRef = useRef(null);
  const districtRef = useRef(null);
  const settlementRef = useRef(null);
  const themeRef = useRef(themeMode);
  const fittedStateRef = useRef(false);
  // -1 on purpose: a fresh instance (including a remount after a theme change)
  // should fit the already-selected district once the map is ready.
  const lastFitKeyRef = useRef(-1);
  const callbacksRef = useRef({ onSelectDistrict, onSelectSettlement, onPickPoint });
  callbacksRef.current = { onSelectDistrict, onSelectSettlement, onPickPoint };
  const inspectRef = useRef(Boolean(inspectMode));
  inspectRef.current = Boolean(inspectMode);
  const [readyTick, setReadyTick] = useState(0);
  const [layerVis, setLayerVis] = useState({ settlements: true, health: true, roads: true, labels: true });
  const layerVisRef = useRef(layerVis);

  geoRef.current = geo;
  stateRef.current = stateMeta;
  districtRef.current = districtData;
  activeDistrict = districtData;
  settlementRef.current = selectedSettlement;
  layerVisRef.current = layerVis;
  themeRef.current = themeMode;

  // ------------------------------------------------------------------ create
  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASEMAP[themeMode] || BASEMAP.light,
      center: [80.9, 26.8],
      zoom: 6.1,
      minZoom: 4.5,
      maxZoom: 15,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl(new maplibregl.FullscreenControl(), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 90, unit: 'metric' }), 'bottom-right');

    const bump = () => setReadyTick((t) => t + 1);
    map.on('load', () => {
      readyRef.current = true;
      bump();
    });
    map.on('style.load', () => {
      if (readyRef.current) bump();
    });
    map.on('error', (e) => {
      if (e?.error) console.warn('OpenMapIndia map:', e.error.message || e.error);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      readyRef.current = false;
      boundRef.current = false;
      fittedStateRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------- theme switching
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    if (map.__omiTheme === themeMode) return;
    map.__omiTheme = themeMode;
    map.setStyle(BASEMAP[themeMode] || BASEMAP.light, { diff: false });
  }, [themeMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) map.__omiTheme = themeMode;
    // only record on initial mount; later changes go through the effect above
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------- layer setup
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    try {
      if (!map.getSource('districts')) addLayers(map, themeRef.current);
      if (!boundRef.current) {
        bindEvents(map, tipRef, hoverRef, callbacksRef, districtRef, inspectRef);
        boundRef.current = true;
      }
      // re-apply everything that survives style reloads
      if (geoRef.current) map.getSource('districts').setData(geoRef.current);
      applyVisibility(map, layerVisRef.current);
      const d = districtRef.current;
      if (d) {
        applyDistrict(map, d, false);
        applyRoadsIfReady(map, d);
      } else {
        clearDistrict(map);
        if (geoRef.current && stateRef.current && !fittedStateRef.current) {
          fittedStateRef.current = true;
          const b = stateRef.current.bbox;
          map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 24, duration: 0 });
        }
      }
      applySettlement(map, settlementRef.current);
    } catch (err) {
      console.error('OpenMapIndia map setup:', err);
    }
  }, [readyTick]);

  // -------------------------------------------------------------------- geo
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource('districts');
    if (src && geo) src.setData(geo);
  }, [geo, readyTick]);

  // ---------------------------------------------------------------- district
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    if (!map.getSource(L.settlements)) return;
    if (districtData) {
      const shouldFit = viewKey !== lastFitKeyRef.current;
      if (shouldFit) lastFitKeyRef.current = viewKey;
      applyDistrict(map, districtData, shouldFit);
      loadRoads(map, districtData);
    } else {
      clearDistrict(map);
    }
  }, [districtData, viewKey, readyTick]);

  // ---------------------------------------------------------------- selected
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    if (!map.getSource(L.selected)) return;
    applySettlement(map, selectedSettlement, true);
  }, [selectedSettlement, readyTick]);

  // -------------------------------------------------------------- inspect UI
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = inspectMode ? 'crosshair' : '';
    if (inspectMode && tipRef.current) tipRef.current.style.display = 'none';
  }, [inspectMode]);

  // ---------------------------------------------------------------- layers UI
  const toggleLayer = (key) => setLayerVis((v) => ({ ...v, [key]: !v[key] }));

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !map.getSource('districts')) return;
    applyVisibility(map, layerVis);
  }, [layerVis, readyTick]);

  const badges = useMemo(() => {
    if (!stateMeta) return 'Uttar Pradesh · loading…';
    return `Uttar Pradesh · ${stateMeta.snapshot} snapshot · ${stateMeta.districts.length} districts`;
  }, [stateMeta]);

  // --------------------------------------------------------------- rendering
  return (
    <div className="omi-map-wrap">
      <div ref={containerRef} className="omi-map" />

      <div className={`omi-map-badge${inspectMode ? ' is-inspect' : ''}`}>
        <span className="omi-map-badge-dot" />
        <span>{inspectMode ? 'Click anywhere on the map to inspect a coordinate' : badges}</span>
      </div>

      <div className="omi-layer-toggles" role="group" aria-label="Map layers">
        <Tooltip label="Click the map to reverse-geocode a coordinate and open its nearest village" placement="bottom">
          <button
            type="button"
            className={`omi-layer-chip omi-inspect-chip${inspectMode ? ' is-active' : ''}`}
            aria-pressed={Boolean(inspectMode)}
            onClick={onToggleInspect}
          >
            <IoLocateOutline aria-hidden="true" />
            {inspectMode ? 'Picking…' : 'Inspect a point'}
          </button>
        </Tooltip>
        {LAYER_TOGGLES.map((t) => (
          <LayerChip
            key={t.key}
            label={t.label}
            hint={t.hint}
            color={t.color}
            on={layerVis[t.key]}
            onClick={() => toggleLayer(t.key)}
          />
        ))}
      </div>

      <div ref={tipRef} className="omi-map-tip" />

      <Card variant="elevated" padding="sm" className="omi-legend">
        <div className="omi-legend-title">
          <IoLayersOutline aria-hidden="true" /> Legend
        </div>
        <div className="omi-legend-scale" />
        <div className="omi-legend-scale-row">
          <span>0 km</span>
          <span>district median to health</span>
          <span>14+ km</span>
        </div>
        <div className="omi-legend-items">
          {BUCKETS.map((b) => (
            <span key={b.key}><i className="omi-dot" style={{ background: b.color }} />{b.label}</span>
          ))}
          <span><i className="omi-dot" style={{ background: FACILITY_COLOR }} />health facility</span>
          <span><i className="omi-legend-line" />straight line</span>
        </div>
        <Text variant="caption-2" tone="tertiary" className="omi-legend-note">
          Dots are mapped settlements of the selected district, coloured by straight-line distance to the nearest mapped health facility.
        </Text>
      </Card>
    </div>
  );
}

// ============================================================================
// map layer definitions
// ============================================================================
function addLayers(map, themeMode) {
  const dark = themeMode === 'dark';
  map.__omiTheme = themeMode;
  map.addSource('districts', { type: 'geojson', data: EMPTY, promoteId: 'slug' });
  map.addSource('district-roads', { type: 'geojson', data: EMPTY });
  map.addSource('district-health', { type: 'geojson', data: EMPTY });
  map.addSource('district-settlements', { type: 'geojson', data: EMPTY, promoteId: 'id' });
  map.addSource('selected-settlement', { type: 'geojson', data: EMPTY });
  map.addSource('straight-lines', { type: 'geojson', data: EMPTY });
  map.addSource('line-endpoints', { type: 'geojson', data: EMPTY });

  const fillRamp = dark
    ? ['interpolate', ['linear'], ['coalesce', ['get', 'median_health_km'], 0], 0, '#211c18', 3, '#431407', 6, '#7c2d12', 9, '#b45309', 12, '#ea580c', 15, '#fb923c']
    : ['interpolate', ['linear'], ['coalesce', ['get', 'median_health_km'], 0], 0, '#fff7ed', 2.5, '#fed7aa', 5, '#fdba74', 7.5, '#fb923c', 10, '#ea580c', 14, '#c2410c'];

  map.addLayer({
    id: L.fill, type: 'fill', source: 'districts',
    paint: {
      'fill-color': fillRamp,
      'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.85, dark ? 0.62 : 0.56],
    },
  });
  map.addLayer({
    id: L.outline, type: 'line', source: 'districts',
    paint: { 'line-color': dark ? '#fdba74' : '#9a3412', 'line-width': 0.7, 'line-opacity': dark ? 0.45 : 0.55 },
  });
  map.addLayer({
    id: L.labels, type: 'symbol', source: 'districts', minzoom: 6.2,
    layout: {
      'text-field': ['upcase', ['get', 'name']],
      'text-font': ['Montserrat SemiBold', 'Open Sans Bold'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 6.3, 8.2, 9, 9.6, 12, 11],
      'text-letter-spacing': 0.075,
      'text-max-width': 8,
      'text-padding': 3,
    },
    paint: {
      'text-color': dark ? '#fde68a' : '#7c2d12',
      'text-halo-color': dark ? 'rgba(12, 10, 9, 0.85)' : 'rgba(255, 253, 249, 0.92)',
      'text-halo-width': 1.4,
      'text-opacity': 0.92,
    },
  });
  map.addLayer({
    id: L.roads, type: 'line', source: 'district-roads',
    paint: {
      'line-color': dark ? '#94a3b8' : '#334155',
      'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.35, 11, 1.1],
      'line-opacity': dark ? 0.5 : 0.4,
    },
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  });
  map.addLayer({
    id: L.health, type: 'circle', source: 'district-health',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 2.2, 11, 4.6, 14, 8],
      'circle-color': FACILITY_COLOR,
      'circle-stroke-color': dark ? '#0b0f19' : '#ffffff',
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 6, 0.5, 11, 1.1],
    },
  });
  map.addLayer({
    id: L.settlements, type: 'circle', source: 'district-settlements',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 1.4, 9, 2.1, 11.5, 3.4, 14, 5.6],
      'circle-color': ['get', 'color'],
      'circle-opacity': 0.86,
      'circle-stroke-color': dark ? '#0b0f19' : '#ffffff',
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 7, 0.25, 12, 0.7],
    },
  });
  map.addLayer({
    id: L.straight, type: 'line', source: 'straight-lines',
    paint: {
      'line-color': ['match', ['get', 'kind'], 'health', '#dc2626', 'road', '#2563eb', '#111827'],
      'line-width': 1.7, 'line-dasharray': [2.5, 2], 'line-opacity': 0.9,
    },
  });
  map.addLayer({
    id: L.endpoints, type: 'circle', source: 'line-endpoints',
    paint: {
      'circle-radius': 5,
      'circle-color': ['match', ['get', 'kind'], 'health', '#dc2626', 'road', '#2563eb', '#111827'],
      'circle-stroke-color': dark ? '#0b0f19' : '#ffffff',
      'circle-stroke-width': 1.6,
    },
  });
  map.addLayer({
    id: L.selected, type: 'circle', source: 'selected-settlement',
    paint: {
      'circle-radius': 7, 'circle-color': dark ? '#0b0f19' : '#ffffff', 'circle-opacity': 0.95,
      'circle-stroke-color': dark ? '#ffffff' : '#1c1917', 'circle-stroke-width': 2.4,
    },
  });
  map.addLayer({
    id: L.selectedLine, type: 'line', source: 'districts',
    filter: ['==', ['get', 'slug'], ''],
    paint: { 'line-color': dark ? '#fff7ed' : '#1c1917', 'line-width': 2.4, 'line-opacity': 0.92 },
  });
}

function applyVisibility(map, vis) {
  for (const t of LAYER_TOGGLES) {
    if (map.getLayer(t.layer)) {
      map.setLayoutProperty(t.layer, 'visibility', vis[t.key] ? 'visible' : 'none');
    }
  }
}

function districtFeatures(data) {
  const settlements = data.settlements.map((s) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [s.coords[1], s.coords[0]] },
    properties: {
      id: s.id, name: s.name, type: s.type,
      health: s.nearest_health.distance_m,
      road: s.nearest_road.distance_m,
      color: bucketColor(s.nearest_health.distance_m),
    },
  }));
  return { type: 'FeatureCollection', features: settlements };
}

function healthFeatures(data) {
  return {
    type: 'FeatureCollection',
    features: data.health_facilities.map((f) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [f.coords[1], f.coords[0]] },
      properties: { name: f.name, type: f.type },
    })),
  };
}

function applyDistrict(map, data, fit) {
  map.setFilter(L.selectedLine, ['==', ['get', 'slug'], data.district_slug]);
  if (fit) {
    const b = data.bbox;
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 44, duration: 850, maxZoom: 10.2 });
  }
  map.getSource(L.settlements).setData(districtFeatures(data));
  map.getSource(L.health).setData(healthFeatures(data));
  map.getSource(L.straight).setData(EMPTY);
  map.getSource(L.selected).setData(EMPTY);
  map.getSource(L.endpoints).setData(EMPTY);
}

function clearDistrict(map) {
  map.setFilter(L.selectedLine, ['==', ['get', 'slug'], '']);
  map.getSource(L.settlements).setData(EMPTY);
  map.getSource(L.health).setData(EMPTY);
  map.getSource(L.roads).setData(EMPTY);
  map.getSource(L.straight).setData(EMPTY);
  map.getSource(L.selected).setData(EMPTY);
  map.getSource(L.endpoints).setData(EMPTY);
}

function applySettlement(map, s, fly = false) {
  if (!s) {
    map.getSource(L.selected).setData(EMPTY);
    map.getSource(L.straight).setData(EMPTY);
    map.getSource(L.endpoints).setData(EMPTY);
    return;
  }
  const h = s.nearest_health;
  const r = s.nearest_road;
  map.getSource(L.selected).setData({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [s.coords[1], s.coords[0]] }, properties: {} }],
  });
  map.getSource(L.endpoints).setData({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: { type: 'Point', coordinates: [h.coords[1], h.coords[0]] }, properties: { kind: 'health' } },
      { type: 'Feature', geometry: { type: 'Point', coordinates: [r.coords[1], r.coords[0]] }, properties: { kind: 'road' } },
    ],
  });
  map.getSource(L.straight).setData({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: { type: 'LineString', coordinates: [[s.coords[1], s.coords[0]], [h.coords[1], h.coords[0]]] }, properties: { kind: 'health' } },
      { type: 'Feature', geometry: { type: 'LineString', coordinates: [[s.coords[1], s.coords[0]], [r.coords[1], r.coords[0]]] }, properties: { kind: 'road' } },
    ],
  });
  if (fly) {
    map.flyTo({ center: [s.coords[1], s.coords[0]], zoom: Math.max(map.getZoom(), 11.2), duration: 700 });
  }
}

// ------------------------------------------------------------------ roads
// Shared cache (the map component is a singleton in the page).
const roadsRefPromise = { geo: null, promise: null };

function loadRoads(map, data) {
  const store = roadsRefPromise;
  if (store.geo) {
    applyRoadsIfReady(map, data);
    return;
  }
  if (!store.promise) {
    store.promise = fetch(`${API}/geo/${STATE}_arterial_roads.geojson`)
      .then((r) => r.json())
      .then((json) => {
        store.geo = json;
        return json;
      })
      .catch((err) => {
        console.warn('OpenMapIndia roads:', err);
        store.promise = null;
        return null;
      });
  }
  const slug = data.district_slug;
  store.promise.then((geo) => {
    if (!geo) return;
    const cur = activeDistrict;
    if (cur && cur.district_slug === slug) applyRoadsIfReady(map, cur);
  });
}

function applyRoadsIfReady(map, data) {
  const store = roadsRefPromise;
  if (!store.geo) return;
  if (!map.getSource(L.roads)) return;
  const b = data.bbox;
  const pad = 0.02;
  const feats = store.geo.features.filter((f) => {
    const g = f.geometry;
    if (!g) return false;
    const lines = g.type === 'MultiLineString' ? g.coordinates : g.type === 'LineString' ? [g.coordinates] : [];
    for (const line of lines) {
      for (const c of line) {
        if (c[0] >= b[0] - pad && c[0] <= b[2] + pad && c[1] >= b[1] - pad && c[1] <= b[3] + pad) return true;
      }
    }
    return false;
  });
  map.getSource(L.roads).setData({ type: 'FeatureCollection', features: feats });
}

// ------------------------------------------------------------------ events
function bindEvents(map, tipRef, hoverRef, callbacksRef, districtRef, inspectRef) {
  const showTip = (html, x, y) => {
    const tip = tipRef.current;
    if (!tip) return;
    tip.innerHTML = html;
    const rect = map.getContainer().getBoundingClientRect();
    tip.style.left = `${x - rect.left}px`;
    tip.style.top = `${y - rect.top}px`;
    tip.style.display = 'block';
  };
  const hideTip = () => {
    if (tipRef.current) tipRef.current.style.display = 'none';
  };
  const setHover = (slug) => {
    if (hoverRef.current && hoverRef.current !== slug) {
      try { map.setFeatureState({ source: 'districts', id: hoverRef.current }, { hover: false }); } catch { /* noop */ }
    }
    hoverRef.current = slug;
    if (slug) {
      try { map.setFeatureState({ source: 'districts', id: slug }, { hover: true }); } catch { /* noop */ }
    }
  };

  map.on('mousemove', L.fill, (e) => {
    const f = e.features?.[0];
    if (!f) return;
    const p = f.properties;
    setHover(p.slug);
    showTip(
      `<b>${esc(p.name)}</b> · <span>${Number(p.median_health_km).toFixed(1)} km</span> median to health · ${fmtInt(p.settlements)} points`,
      e.originalEvent.clientX,
      e.originalEvent.clientY
    );
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', L.fill, () => {
    setHover(null);
    hideTip();
    map.getCanvas().style.cursor = '';
  });

  map.on('mousemove', L.settlements, (e) => {
    const p = e.features?.[0]?.properties;
    if (!p) return;
    const name = p.name ? esc(p.name) : `Unnamed ${esc(p.type)}`;
    showTip(
      `<b>${name}</b> · <span>${(p.health / 1000).toFixed(1)} km</span> to health · ${(p.road / 1000).toFixed(1)} km to road`,
      e.originalEvent.clientX,
      e.originalEvent.clientY
    );
    map.getCanvas().style.cursor = 'pointer';
  });
  map.on('mouseleave', L.settlements, () => {
    hideTip();
    map.getCanvas().style.cursor = '';
  });

  map.on('click', (e) => {
    try {
      if (inspectRef.current) {
        callbacksRef.current.onPickPoint(e.lngLat.lat, e.lngLat.lng);
        return;
      }
      const set = map.queryRenderedFeatures(e.point, { layers: [L.settlements] })[0];
      if (set) {
        callbacksRef.current.onSelectSettlement(Number(set.properties.id));
        return;
      }
      const dist = map.queryRenderedFeatures(e.point, { layers: [L.fill] })[0];
      if (dist && dist.properties.slug !== districtRef.current?.district_slug) {
        callbacksRef.current.onSelectDistrict(dist.properties.slug, true);
      }
    } catch { /* style mid-reload */ }
  });
}
