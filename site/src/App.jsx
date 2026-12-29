import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Badge, Button, Card, EmptyState, Heading, IconButton, MayProvider, Skeleton, Stack, Tab,
  TabList, Tabs, Text, Tooltip, toast, useMayTheme, useReducedMotion,
} from '@adit_firdaus/may-ui';
import { IoAlertCircleOutline, IoMoonOutline, IoSunnyOutline } from 'react-icons/io5';
import { OpenMapIndia, distanceMeters } from '../../sdk/index.js';
import MapView from './MapView.jsx';
import AtlasPanel from './AtlasPanel.jsx';
import { DataPanel, Footer, RankingsPanel, UseItPanel } from './ContentPanels.jsx';
import { API, STATE, VERSION, fmtInt, fmtPopShort } from './format.js';

const THEME_KEY = 'omi-theme';

async function getJSON(path) {
  const res = await fetch(`${API}/${path}`);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  return res.json();
}

export default function App() {
  const [mode, setMode] = useState(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch {
      /* private mode */
    }
  }, [mode]);

  return (
    <MayProvider
      className="omi-root"
      theme={{
        mode,
        tokens: { radiusCard: '20px' },
        light: { colorPrimary: '#c2410c', colorTint: '#c2410c' },
        dark: { colorPrimary: '#c2410c', colorTint: '#fdba74' },
      }}
    >
      <Shell onToggleTheme={() => setMode((m) => (m === 'dark' ? 'light' : 'dark'))} />
    </MayProvider>
  );
}

function AnimatedNumber({ value, format = fmtInt }) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(reduced ? value : 0);
  useEffect(() => {
    if (value == null) return undefined;
    if (reduced) {
      setDisplay(value);
      return undefined;
    }
    let raf = 0;
    const start = performance.now();
    const durationMs = 720;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(value * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return <>{format(display)}</>;
}

function Stat({ label, value, format = fmtInt, title }) {
  return (
    <div className="omi-stat" title={title}>
      <Text variant="caption-2" tone="secondary" weight="semibold" className="omi-stat-label">{label}</Text>
      <Text variant="title-3" weight="bold" className="omi-stat-value">
        {value == null ? '—' : <AnimatedNumber value={value} format={format} />}
      </Text>
    </div>
  );
}

function BrandMark() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#1c1917" />
      <circle cx="16" cy="16" r="7.2" fill="none" stroke="#fb923c" strokeWidth="2.2" />
      <circle cx="16" cy="16" r="2.5" fill="#fb923c" />
      <path d="M16 2.5v4M16 25.5v4M2.5 16h4M25.5 16h4" stroke="#fb923c" strokeWidth="1.4" strokeLinecap="round" opacity="0.65" />
    </svg>
  );
}

function Shell({ onToggleTheme }) {
  const { resolvedMode } = useMayTheme();
  const themeMode = resolvedMode === 'dark' ? 'dark' : 'light';

  const [boot, setBoot] = useState({ loading: true, error: null, india: null, state: null, geo: null, manifest: null });
  const [tab, setTab] = useState('atlas');
  const [districtSlug, setDistrictSlug] = useState('basti');
  const [districtData, setDistrictData] = useState(null);
  const [districtLoading, setDistrictLoading] = useState(true);
  const [viewKey, setViewKey] = useState(0);
  const [selectedSettlement, setSelectedSettlement] = useState(null);
  const [settlementsIndex, setSettlementsIndex] = useState(null);
  const [inspectMode, setInspectMode] = useState(false);
  const sdkRef = useRef(null);

  const cacheRef = useRef(new Map());
  const requestRef = useRef(0);

  const getSdk = useCallback(() => {
    if (!sdkRef.current) {
      let base = `${API}/`;
      try {
        base = new URL(`${API}/`, document.baseURI).href;
      } catch {
        /* relative fallback */
      }
      sdkRef.current = new OpenMapIndia({ baseUrl: base });
    }
    return sdkRef.current;
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      getJSON('india.json'),
      getJSON(`states/${STATE}.json`),
      getJSON(`geo/${STATE}_districts.geojson`),
      getJSON('manifest.json'),
    ])
      .then(([india, state, geo, manifest]) => {
        if (!alive) return;
        setBoot({ loading: false, error: null, india, state, geo, manifest });
      })
      .catch((err) => {
        if (!alive) return;
        setBoot((b) => ({ ...b, loading: false, error: err.message || String(err) }));
      });
    return () => {
      alive = false;
    };
  }, []);

  const districts = useMemo(() => {
    if (!boot.state) return [];
    return boot.state.districts.slice().sort((a, b) => a.name.localeCompare(b.name));
  }, [boot.state]);

  const loadDistrict = useCallback(async (slug) => {
    if (cacheRef.current.has(slug)) return cacheRef.current.get(slug);
    const data = await getJSON(`districts/${STATE}/${slug}.json`);
    cacheRef.current.set(slug, data);
    return data;
  }, []);

  const selectDistrict = useCallback(
    async (slug) => {
      const req = (requestRef.current += 1);
      setDistrictSlug(slug);
      setSelectedSettlement(null);
      setDistrictLoading(true);
      try {
        const data = await loadDistrict(slug);
        if (req !== requestRef.current) return null;
        setDistrictData(data);
        setDistrictLoading(false);
        setViewKey((k) => k + 1);
        return data;
      } catch (err) {
        if (req === requestRef.current) {
          setDistrictLoading(false);
          console.error(err);
        }
        return null;
      }
    },
    [loadDistrict]
  );

  // Initial district once data is in.
  const bootedRef = useRef(false);
  useEffect(() => {
    if (!boot.state || bootedRef.current) return;
    bootedRef.current = true;
    const first = boot.state.districts.some((d) => d.slug === 'basti')
      ? 'basti'
      : boot.state.districts[0]?.slug;
    if (first) selectDistrict(first);
  }, [boot.state, selectDistrict]);

  // "/" jumps to the Atlas district search from anywhere.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
      e.preventDefault();
      setTab('atlas');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const input = document.querySelector('.omi-panel [role="combobox"]');
          input?.focus();
        });
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const changeTab = useCallback((next) => {
    setTab(next);
    document.querySelector('.omi-sidebar')?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Settlement index is only needed by the Rankings tab.
  useEffect(() => {
    if (tab !== 'rankings' || settlementsIndex || !boot.state) return;
    let alive = true;
    getJSON(`states/${STATE}/settlements.json`)
      .then((raw) => {
        if (alive) setSettlementsIndex(raw.settlements || []);
      })
      .catch((err) => {
        console.warn(err);
        if (alive) setSettlementsIndex([]);
      });
    return () => {
      alive = false;
    };
  }, [tab, settlementsIndex, boot.state]);

  const selectSettlement = useCallback(
    (id) => {
      const s = districtData?.settlements.find((x) => x.id === id);
      if (s) setSelectedSettlement(s);
    },
    [districtData]
  );

  const scrollSidebarTop = () => {
    document.querySelector('.omi-sidebar')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openDistrictFromRanking = useCallback(
    (slug) => {
      setTab('atlas');
      scrollSidebarTop();
      selectDistrict(slug);
    },
    [selectDistrict]
  );

  const openSettlementFromRanking = useCallback(
    async (slug, id) => {
      setTab('atlas');
      scrollSidebarTop();
      const data = await selectDistrict(slug);
      if (!data) return;
      const s = data.settlements.find((x) => String(x.id) === String(id));
      if (s) setSelectedSettlement(s);
    },
    [selectDistrict]
  );

  // Map click while "Inspect a point" is active: reverse-geocode with the SDK,
  // open the settlement's district and select its nearest village.
  const handlePickPoint = useCallback(
    async (lat, lon) => {
      const sdk = getSdk();
      const toastId = toast('Inspecting point…', { duration: 0 });
      try {
        let base = `${API}/`;
        try { base = new URL(`${API}/`, document.baseURI).href; } catch { /* relative */ }
        const localSdk = new OpenMapIndia({ baseUrl: base });
        const district = await localSdk.findDistrict(lat, lon);
        if (!district) {
          toast('That point is outside Uttar Pradesh', {
            id: toastId, tone: 'warning', description: 'Coverage is currently Uttar Pradesh only.',
          });
          return;
        }
        const data = await selectDistrict(district.slug);
        if (!data) {
          toast('Could not load that district', { id: toastId, tone: 'warning' });
          return;
        }
        const index = await sdk.getSettlementsIndex(STATE);
        let best = null;
        let bestD = Infinity;
        for (const s of index) {
          if (s.districtSlug !== district.slug) continue;
          const d = distanceMeters(lat, lon, s.lat, s.lon);
          if (d < bestD) { bestD = d; best = s; }
        }
        if (!best) {
          toast('No settlement found in this district', { id: toastId, tone: 'warning' });
          return;
        }
        const s = data.settlements.find((x) => String(x.id) === String(best.id));
        if (s) {
          setSelectedSettlement(s);
          const roadKm = s.nearest_health.road_distance_m != null
            ? `${(s.nearest_health.road_distance_m / 1000).toFixed(1)} km by road`
            : null;
          toast(`Nearest village: ${best.name} · ${(bestD / 1000).toFixed(1)} km away`, {
            id: toastId,
            tone: 'success',
            description: `Nearest mapped health facility: ${(s.nearest_health.distance_m / 1000).toFixed(1)} km straight-line${roadKm ? ` · ${roadKm}` : ''}`,
            duration: 5000,
          });
        } else {
          toast(`Nearest village: ${best.name} · ${(bestD / 1000).toFixed(1)} km away`, { id: toastId, tone: 'success' });
        }
      } catch (err) {
        toast('Could not inspect that point', { id: toastId, tone: 'warning', description: String(err.message || err) });
      }
    },
    [getSdk, selectDistrict]
  );

  const stats = boot.india?.stats;
  const dataVersion = boot.india?.version || VERSION;

  return (
    <div className="omi-layout">
      <aside className="omi-sidebar">
        <header className="omi-masthead">
          <Stack direction="row" align="center" justify="space-between" gap={2}>
            <Stack direction="row" align="center" gap={2}>
              <BrandMark />
              <Text variant="headline" weight="semibold" className="omi-brand-name">OpenMapIndia</Text>
            </Stack>
            <Stack direction="row" align="center" gap={1}>
              <Badge variant="tinted" tone="tint">UP · v{dataVersion}</Badge>
              <Tooltip label={themeMode === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance'}>
                <IconButton
                  aria-label="Toggle colour theme"
                  variant="plain"
                  size="sm"
                  onClick={onToggleTheme}
                >
                  {themeMode === 'dark' ? <IoSunnyOutline /> : <IoMoonOutline />}
                </IconButton>
              </Tooltip>
            </Stack>
          </Stack>

          <Heading level={1} size="large-title" className="omi-hero-title">
            Rural access data for <em>Uttar Pradesh</em>, as a dependency.
          </Heading>

          <Text variant="callout" tone="secondary" className="omi-lede">
            Every district, settlement, mapped health facility and arterial road — with nearest-facility
            distances. <b>CDN API, GeoJSON and a zero-dependency SDK</b> for your map app.
            {boot.state ? ` Snapshot ${boot.state.snapshot}.` : ''}
          </Text>

          <Card variant="nested" padding="none" className="omi-stats-card">
            <div className="omi-stats" aria-label="Dataset totals">
              <Stat label="Districts" value={stats?.districts ?? null} />
              <Stat label="Settlements" value={stats?.settlements ?? null} title="Census 2011 villages + OSM cities/towns" />
              <Stat label="Facilities" value={stats?.health_facilities ?? null} />
              <Stat label="Population" value={stats?.population ?? null} format={fmtPopShort} title="Census 2011 rural population" />
            </div>
          </Card>
        </header>

        <div className="omi-tabs-wrap">
          <Tabs value={tab} onValueChange={changeTab} variant="pill" size="sm">
            <TabList fullWidth aria-label="Sections">
              <Tab value="atlas">Atlas</Tab>
              <Tab value="rankings">Rankings</Tab>
              <Tab value="use">Use it</Tab>
              <Tab value="data">Data</Tab>
            </TabList>
          </Tabs>
        </div>

        <main className="omi-panel">
          {boot.loading ? (
            <Stack gap={4} aria-busy="true">
              <Card variant="elevated" padding="md">
                <Stack gap={3}>
                  <Skeleton variant="text" width="42%" height={18} label="Loading dataset" />
                  <div className="omi-tiles-tray">
                    <div className="omi-tiles">
                      {[0, 1, 2, 3].map((i) => (
                        <Skeleton key={i} variant="block" height={92} radius="card" />
                      ))}
                    </div>
                  </div>
                  <Skeleton variant="text" lines={2} />
                </Stack>
              </Card>
              <Card variant="elevated" padding="md">
                <Skeleton variant="text" lines={4} />
              </Card>
            </Stack>
          ) : null}

          {boot.error ? (
            <Card variant="elevated" padding="lg">
              <EmptyState
                glyph={<IoAlertCircleOutline />}
                title="Could not load the dataset"
                description={boot.error}
                action={<Button onClick={() => window.location.reload()}>Retry</Button>}
              />
            </Card>
          ) : null}

          {!boot.loading && !boot.error && boot.state ? (
            <>
              <div className="omi-tab-pane" hidden={tab !== 'atlas'}>
                <AtlasPanel
                  districts={districts}
                  districtSlug={districtSlug}
                  onSelectDistrict={selectDistrict}
                  data={districtData}
                  loading={districtLoading}
                  state={boot.state}
                  selectedSettlement={selectedSettlement}
                  onSelectSettlement={selectSettlement}
                  onClearSettlement={() => setSelectedSettlement(null)}
                />
              </div>
              <div className="omi-tab-pane" hidden={tab !== 'rankings'}>
                {tab === 'rankings' ? (
                  <RankingsPanel
                    state={boot.state}
                    settlementsIndex={settlementsIndex}
                    onOpenDistrict={openDistrictFromRanking}
                    onOpenSettlement={openSettlementFromRanking}
                  />
                ) : null}
              </div>
              <div className="omi-tab-pane" hidden={tab !== 'use'}>
                {tab === 'use' ? <UseItPanel /> : null}
              </div>
              <div className="omi-tab-pane" hidden={tab !== 'data'}>
                {tab === 'data' ? <DataPanel manifest={boot.manifest} /> : null}
              </div>
            </>
          ) : null}
        </main>

        <Footer version={dataVersion} />
      </aside>

      <MapView
        themeMode={themeMode}
        geo={boot.geo}
        stateMeta={boot.state}
        districtData={districtData}
        viewKey={viewKey}
        selectedSettlement={selectedSettlement}
        inspectMode={inspectMode}
        onToggleInspect={() => setInspectMode((v) => !v)}
        onPickPoint={handlePickPoint}
        onSelectDistrict={selectDistrict}
        onSelectSettlement={selectSettlement}
      />
    </div>
  );
}
