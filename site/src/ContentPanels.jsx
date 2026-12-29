import { useMemo, useState } from 'react';
import {
  Accordion, AccordionItem, Badge, Button, Card, Field, Heading, IconTile, Input, List, ListRow,
  SegmentedControl, Skeleton, Stack, Text, toast,
} from '@adit_firdaus/may-ui';
import {
  IoAlertCircleOutline, IoCheckmark, IoCloudDownloadOutline, IoCodeSlashOutline, IoCopyOutline,
  IoDocumentTextOutline, IoLogoGithub, IoLogoPython, IoOpenOutline, IoTerminalOutline,
} from 'react-icons/io5';
import { OpenMapIndia } from '../../sdk/index.js';
import { API, STATE, fmtInt, fmtKm, fmtPopShort, titleCaseSlug } from './format.js';

function localSdk() {
  let base = `${API}/`;
  try {
    base = new URL(`${API}/`, document.baseURI).href;
  } catch {
    /* relative fallback */
  }
  return new OpenMapIndia({ baseUrl: base });
}

// ============================================================================
// Rankings
// ============================================================================
export function RankingsPanel({ state, settlementsIndex, onOpenDistrict, onOpenSettlement }) {
  const [which, setWhich] = useState('worst');
  const rows = which === 'worst'
    ? state.rankings.most_isolated_districts
    : state.rankings.best_served_districts;

  const remote = useMemo(() => {
    if (!settlementsIndex) return null;
    // Row: [id, name, lat, lon, type, district_slug, health_straight_m, health_road_m, highway_m, population]
    return settlementsIndex
      .slice()
      .sort((a, b) => (b[6] ?? 0) - (a[6] ?? 0))
      .slice(0, 15);
  }, [settlementsIndex]);

  return (
    <Stack gap={5}>
      <Stack gap={2}>
        <Text variant="caption-1" tone="secondary" weight="semibold" className="omi-eyebrow">District rankings</Text>
        <Heading level={2} size="title-2">Where access thins out</Heading>
        <Text variant="footnote" tone="secondary">
          Ranked by median straight-line distance from a mapped settlement to the nearest mapped health facility.
        </Text>
      </Stack>

      <SegmentedControl
        options={[
          { value: 'worst', label: 'Most isolated' },
          { value: 'best', label: 'Best served' },
        ]}
        value={which}
        onValueChange={setWhich}
        size="sm"
        fullWidth
        aria-label="Ranking direction"
      />

      <List variant="inset">
        {rows.map((r, i) => (
          <ListRow
            key={r.slug}
            leading={<span className="omi-rank-num">{String(i + 1).padStart(2, '0')}</span>}
            title={r.name}
            subtitle={`${fmtInt(r.settlements)} villages · ${fmtPopShort(r.population)} people · ${r.pct_within_5km_health}% within 5 km`}
            detail={`${Number(r.median_health_km).toFixed(1)} km`}
            onClick={() => onOpenDistrict(r.slug)}
          />
        ))}
      </List>

      <Stack gap={2}>
        <Text variant="caption-1" tone="secondary" weight="semibold" className="omi-eyebrow">Settlements</Text>
        <Heading level={2} size="title-2">Most remote villages</Heading>
        <Text variant="footnote" tone="secondary">
          Farthest (straight line) from any mapped health facility, statewide. Tap one to open it in the atlas.
        </Text>
      </Stack>

      {!remote ? (
        <Card variant="elevated" padding="md">
          <Stack gap={3} aria-busy="true">
            <Skeleton variant="text" lines={1} width="55%" height={16} label="Loading settlement index" />
            <List variant="plain">
              {[0, 1, 2, 3, 4].map((i) => (
                <div className="omi-skeleton-row" key={i}>
                  <Skeleton variant="circle" width={18} height={18} />
                  <Stack gap={1} fullWidth>
                    <Skeleton variant="text" width={`${55 - i * 5}%`} height={12} />
                    <Skeleton variant="text" width="30%" height={10} />
                  </Stack>
                </div>
              ))}
            </List>
          </Stack>
        </Card>
      ) : (
        <List variant="inset">
          {remote.map(([id, name, , , type, districtSlug, healthM, , , population], i) => (
            <ListRow
              key={String(id)}
              leading={<span className="omi-rank-num">{String(i + 1).padStart(2, '0')}</span>}
              title={name}
              subtitle={`${titleCaseSlug(districtSlug)}${population ? ` · pop ${fmtInt(population)}` : ''}`}
              detail={fmtKm(healthM / 1000)}
              onClick={() => onOpenSettlement(districtSlug, id)}
            />
          ))}
        </List>
      )}
    </Stack>
  );
}

// ============================================================================
// Use it
// ============================================================================
const SNIPPETS = [
  {
    id: 'esm',
    title: 'Browser / ESM',
    subtitle: 'One import straight from the repo via jsDelivr',
    tag: 'JS',
    gradient: 'blue',
    icon: <IoCodeSlashOutline />,
    code: `import { OpenMapIndia } from "https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/sdk/index.js";

const omi = new OpenMapIndia();

// Where is this GPS point?
const nearest = await omi.findNearestSettlement(26.80, 82.72);
console.log(nearest.name, nearest.districtSlug, nearest.distanceKm + " km");

// Which district contains it? (client-side point-in-polygon)
const district = await omi.findDistrict(26.80, 82.72);

// Points within 10 km, and points far from care
const nearby = await omi.findSettlementsNear(26.80, 82.72, 10);
const gap = await omi.underservedSettlements({ minHealthKm: 5, limit: 50 });

// Boundaries & POIs as GeoJSON
const boundaries = await omi.getDistrictsGeoJSON();
const facilities = await omi.getHealthFacilitiesGeoJSON();`,
  },
  {
    id: 'install',
    title: 'Install as a package',
    subtitle: 'npm or pip, straight from GitHub',
    tag: 'npm · pip',
    gradient: 'green',
    icon: <IoCloudDownloadOutline />,
    code: `# JavaScript (npm, from GitHub)
npm install github:maniratansingh/open-map-india

# Python (pip, from GitHub)
pip install git+https://github.com/maniratansingh/open-map-india.git`,
  },
  {
    id: 'python',
    title: 'Python',
    subtitle: 'Same data, zero dependencies',
    tag: 'Python',
    gradient: 'orange',
    icon: <IoLogoPython />,
    code: `from openmapindia import OpenMapIndia

omi = OpenMapIndia()                      # jsDelivr CDN by default
state = omi.get_state("uttar_pradesh")
print(len(state["districts"]), "districts")

basti = omi.get_district("basti")
far = [s for s in basti["settlements"] if s["nearest_health"]["distance_m"] > 10000]
print(len(far), "settlements are more than 10 km from a health facility")

print(omi.find_nearest_settlement(26.7973, 82.7184))`,
  },
  {
    id: 'rest',
    title: 'REST / curl',
    subtitle: 'No SDK needed — plain static files',
    tag: 'HTTP',
    gradient: 'gray',
    icon: <IoTerminalOutline />,
    code: `BASE=https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/api/v1

curl $BASE/india.json
curl $BASE/districts/uttar_pradesh/basti.json
curl $BASE/geo/uttar_pradesh_districts.geojson
curl $BASE/geo/uttar_pradesh_health_facilities.geojson`,
  },
  {
    id: 'maplibre',
    title: 'MapLibre GL',
    subtitle: 'Draw the districts with access metrics',
    tag: 'Map',
    gradient: 'purple',
    icon: <IoMapGlyph />,
    code: `const districts = await (await fetch(\`\${BASE}/geo/uttar_pradesh_districts.geojson\`)).json();

map.addSource("up-districts", { type: "geojson", data: districts });
map.addLayer({
  id: "up-districts-fill",
  type: "fill",
  source: "up-districts",
  paint: {
    "fill-color": ["interpolate", ["linear"], ["get", "median_health_km"],
      0, "#fef3c7", 5, "#fb923c", 12, "#b91c1c"],
    "fill-opacity": 0.55
  }
});`,
  },
];

function IoMapGlyph() {
  return (
    <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z" />
      <path d="M9 4v13M15 6.5v13" />
    </svg>
  );
}

const EXAMPLE_LINKS = [
  ['MapLibre', 'examples/maplibre.html'],
  ['Leaflet', 'examples/leaflet.html'],
  ['Embed widget', 'examples/widget.html'],
  ['Node', 'examples/nearest.mjs'],
  ['Python', 'examples/python_report.py'],
  ['API reference', 'API_REFERENCE.md'],
  ['README', './README.md'],
];

function Playground() {
  const [lat, setLat] = useState('26.80');
  const [lon, setLon] = useState('82.72');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const run = async () => {
    const la = parseFloat(lat);
    const lo = parseFloat(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) {
      setResult({ error: 'Enter a valid latitude (−90…90) and longitude (−180…180).' });
      return;
    }
    setBusy(true);
    try {
      const sdk = localSdk();
      const [nearest, district] = await Promise.all([
        sdk.findNearestSettlement(la, lo),
        sdk.findDistrict(la, lo),
      ]);
      setResult({
        input: { lat: la, lon: lo },
        district: district
          ? {
              name: district.name,
              slug: district.slug,
              lgd_code: district.lgd_code,
              median_health_km: district.median_health_km,
              median_health_road_km: district.median_health_road_km,
              pct_population_within_5km_health: district.pct_population_within_5km_health,
            }
          : null,
        nearestSettlement: nearest
          ? {
              id: nearest.id,
              name: nearest.name,
              district: nearest.districtSlug,
              population: nearest.population,
              straight_line_km: nearest.distanceKm,
              health_straight_km: Number((nearest.healthDistanceM / 1000).toFixed(1)),
              health_road_km:
                nearest.healthRoadDistanceM != null
                  ? Number((nearest.healthRoadDistanceM / 1000).toFixed(1))
                  : null,
              highway_km: Number((nearest.roadDistanceM / 1000).toFixed(1)),
            }
          : null,
      });
    } catch (err) {
      setResult({ error: String(err.message || err) });
    }
    setBusy(false);
  };

  return (
    <Card variant="elevated" padding="md">
      <Stack gap={3}>
        <Stack gap={1}>
          <Text variant="caption-1" tone="secondary" weight="semibold" className="omi-eyebrow">
            Live playground
          </Text>
          <Heading level={2} size="title-3">Try the SDK on any coordinate</Heading>
          <Text variant="footnote" tone="secondary">
            Runs in your browser against the same static API using the real SDK methods.
          </Text>
        </Stack>
        <div className="omi-playground-form">
          <Field label="Latitude">
            <Input value={lat} onChange={(e) => setLat(e.target.value)} inputMode="decimal" size="sm" fullWidth />
          </Field>
          <Field label="Longitude">
            <Input value={lon} onChange={(e) => setLon(e.target.value)} inputMode="decimal" size="sm" fullWidth />
          </Field>
          <Button variant="tinted" size="sm" loading={busy} onClick={run} className="omi-playground-run">
            Run
          </Button>
        </div>
        {result ? (
          <pre className="omi-code omi-playground-out" tabIndex={0} aria-label="Playground output">
            <code>{JSON.stringify(result, null, 2)}</code>
          </pre>
        ) : null}
      </Stack>
    </Card>
  );
}

export function UseItPanel() {
  const [copied, setCopied] = useState(null);

  const copy = async (item) => {
    try {
      await navigator.clipboard.writeText(item.code);
      setCopied(item.id);
      setTimeout(() => setCopied((c) => (c === item.id ? null : c)), 1600);
      toast('Copied to clipboard', { tone: 'success', duration: 1600 });
    } catch {
      toast('Could not access clipboard — select and copy manually', { tone: 'warning' });
    }
  };

  return (
    <Stack gap={4}>
      <Stack gap={2}>
        <Text variant="caption-1" tone="secondary" weight="semibold" className="omi-eyebrow">Zero-dependency SDK</Text>
        <Heading level={2} size="title-2">Drop it into any map app</Heading>
        <Text variant="footnote" tone="secondary">
          Browser ESM straight from the GitHub repo via jsDelivr. No key, no build step, no account.
          Pin <span className="omi-mono">@v2.1.0</span> in production, or leave <span className="omi-mono">@main</span> for the latest snapshot.
        </Text>
        <Card variant="grouped" padding="sm">
          <Stack direction="row" gap={2} align="flex-start">
            <span className="omi-note-icon"><IoAlertCircleOutline /></span>
            <Text variant="footnote" tone="secondary">
              Use your own basemap (OSM, CARTO, Mapbox, Google…). OpenMapIndia is the <b>derived Uttar Pradesh access layer</b> those tools don’t give you: nearest health facility &amp; arterial road distances, rankings, reverse lookup and district lookup — precomputed, cacheable and redistributable under ODbL.
            </Text>
          </Stack>
        </Card>
      </Stack>

      <Playground />

      <Accordion type="single" defaultValue={['esm']} collapsible>
        {SNIPPETS.map((item) => (
          <AccordionItem
            key={item.id}
            value={item.id}
            title={item.title}
            subtitle={item.subtitle}
            leading={<IconTile gradient={item.gradient} size="sm">{item.icon}</IconTile>}
            detail={item.tag}
          >
            <Stack gap={2} className="omi-acc-body">
              <Stack direction="row" justify="space-between" align="center" gap={2}>
                <Text variant="caption-2" tone="tertiary">Tap to copy into your project</Text>
                <Button
                  size="xs"
                  variant="gray"
                  leadingIcon={copied === item.id ? <IoCheckmark /> : <IoCopyOutline />}
                  onClick={() => copy(item)}
                >
                  {copied === item.id ? 'Copied' : 'Copy'}
                </Button>
              </Stack>
              <pre className="omi-code" tabIndex={0} aria-label={`${item.title} example`}><code>{item.code}</code></pre>
            </Stack>
          </AccordionItem>
        ))}
      </Accordion>

      <Stack gap={2}>
        <Text variant="caption-1" tone="secondary" weight="semibold" className="omi-eyebrow">Runnable examples &amp; embeddable widget</Text>
        <div className="omi-link-row">
          {EXAMPLE_LINKS.map(([label, href]) => (
            <Button key={href} size="sm" variant="gray" asChild>
              <a href={href} target="_blank" rel="noopener">{label}</a>
            </Button>
          ))}
        </div>
      </Stack>
    </Stack>
  );
}

// ============================================================================
// Data
// ============================================================================
const DATA_ROWS = [
  ['india.json', 'Coverage, totals, endpoint map', 'india.json'],
  ['states/uttar_pradesh.json', 'State dossier: districts, rankings, analytics', 'states/uttar_pradesh.json'],
  ['districts/uttar_pradesh/{district}.json', 'Per-district package (e.g. basti.json)', 'districts/uttar_pradesh/basti.json'],
  ['search_index.json', 'District search index', 'search_index.json'],
  ['states/uttar_pradesh/settlements.json', 'Compact settlement index (reverse lookup)', 'states/uttar_pradesh/settlements.json'],
  ['states/uttar_pradesh/districts.csv', 'District summary table (spreadsheet / pandas)', 'states/uttar_pradesh/districts.csv'],
  ['geo/uttar_pradesh_districts.geojson', 'District boundaries + access metrics', 'geo/uttar_pradesh_districts.geojson'],
  ['geo/uttar_pradesh_health_facilities.geojson', 'Mapped health facilities (points)', 'geo/uttar_pradesh_health_facilities.geojson'],
  ['geo/uttar_pradesh_arterial_roads.geojson', 'Arterial roads (lines)', 'geo/uttar_pradesh_arterial_roads.geojson'],
  ['manifest.json', 'Every file with byte size', 'manifest.json'],
];

function humanSize(bytes) {
  if (bytes == null) return '—';
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${Math.round(bytes / 1e3)} KB`;
}

export function DataPanel({ manifest }) {
  const files = manifest?.files || {};
  const totalBytes = Object.values(files).reduce((a, b) => a + b, 0);

  return (
    <Stack gap={5}>
      <Stack gap={2}>
        <Text variant="caption-1" tone="secondary" weight="semibold" className="omi-eyebrow">Static API · CDN-mirrored from GitHub</Text>
        <Stack direction="row" align="center" justify="space-between" gap={2} wrap>
          <Heading level={2} size="title-2">Files &amp; endpoints</Heading>
          <Badge tone="neutral" variant="tinted">
            {Object.keys(files).length} files · {humanSize(totalBytes)}
          </Badge>
        </Stack>
        <Text variant="footnote" tone="secondary">
          Everything is a plain JSON/GeoJSON file. Prefix the paths below with{' '}
          <span className="omi-mono break">https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/api/v1/</span>{' '}
          to use them from any app.
        </Text>
      </Stack>

      <List variant="inset">
        {DATA_ROWS.map(([label, desc, path], i) => (
          <ListRow
            key={path}
            asChild
            className="omi-data-row"
            leading={
              <IconTile gradient={i % 3 === 0 ? 'blue' : i % 3 === 1 ? 'indigo' : 'teal'} size="sm">
                {i === 4 ? <IoTerminalOutline /> : <IoDocumentTextOutline />}
              </IconTile>
            }
            title={<span className="omi-mono omi-data-path">{label}</span>}
            subtitle={desc}
            detail={humanSize(files[path])}
            accessory={<IoOpenOutline className="omi-muted-icon" />}
          >
            <a href={`${API}/${path}`} target="_blank" rel="noopener" />
          </ListRow>
        ))}
      </List>

      <Card variant="elevated" padding="md">
        <Stack gap={2}>
          <Stack direction="row" align="center" justify="space-between" gap={2}>
            <Heading level={2} size="title-3">Uttar Pradesh access report</Heading>
            <Button size="sm" variant="tinted" asChild>
              <a href="REPORT.md" target="_blank" rel="noopener">Open report</a>
            </Button>
          </Stack>
          <Text variant="footnote" tone="secondary">
            A generated, citable summary of the snapshot — rankings, most remote settlements, method, and caveats.
          </Text>
        </Stack>
      </Card>

      <Stack gap={2}>
        <Text variant="caption-1" tone="secondary" weight="semibold" className="omi-eyebrow">Licence &amp; attribution</Text>
        <List variant="inset">
          <ListRow title="OSM-derived data" subtitle="api/ and REPORT.md" detail="ODbL 1.0" chevron={false} />
          <ListRow title="Census 2011 villages" subtitle="names, population, coordinates" detail="CC0 1.0" chevron={false} />
          <ListRow title="Code" subtitle="SDK, site and pipeline" detail="MIT" chevron={false} />
          <ListRow title="Attribution" subtitle="required when you use the data" detail="© OpenStreetMap" chevron={false} />
        </List>
        <Text variant="caption-2" tone="tertiary">
          Straight-line distances and approximate road-graph distances (OSM drivable roads) to the nearest mapped facility — not live navigation or emergency dispatch. See{' '}
          <a href="NOTICE.md" target="_blank" rel="noopener">NOTICE.md</a> and{' '}
          <a href="REPORT.md" target="_blank" rel="noopener">REPORT.md</a> for method and caveats.
        </Text>
      </Stack>
    </Stack>
  );
}

export function Footer({ version }) {
  return (
    <footer className="omi-footer">
      <Stack direction="row" align="center" justify="space-between" gap={2} wrap>
        <Text variant="caption-2" tone="tertiary">
          © OpenStreetMap contributors · Census of India 2011 · data ODbL 1.0 / CC0 · code MIT · v{version}
        </Text>
        <Stack direction="row" gap={2} align="center">
          <a className="omi-footer-link" href="https://github.com/maniratansingh/open-map-india" target="_blank" rel="noopener">
            <IoLogoGithub /> GitHub
          </a>
          <a className="omi-footer-link" href="REPORT.md" target="_blank" rel="noopener">Report</a>
        </Stack>
      </Stack>
    </footer>
  );
}
