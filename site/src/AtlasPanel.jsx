import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Button, Card, Combobox, EmptyState, Heading, IconTile, Kbd, List, ListRow, NoticeBar,
  Pagination, Progress, SearchField, SegmentedControl, Select, Stack, Statistic, Tag, Text,
  motion, useReducedMotion,
} from '@adit_firdaus/may-ui';
import {
  IoAlertCircleOutline, IoCheckmark, IoClose, IoMedkitOutline, IoNavigateOutline,
  IoShieldCheckmarkOutline, IoTrailSignOutline,
} from 'react-icons/io5';
import {
  BUCKETS, bucketIndex, fmtInt, fmtKm, fmtMetersAsKm, fmtPopShort, inBucket, rankAmongAll,
  settlementSourceLabel, titleCaseSlug,
} from './format.js';

const FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  ...BUCKETS.map((b) => ({ value: b.key, label: b.label })),
];

const SORT_OPTIONS = [
  { value: 'name', label: 'Name A → Z' },
  { value: 'health', label: 'Farthest from health' },
  { value: 'healthRoad', label: 'Farthest by road' },
  { value: 'road', label: 'Farthest from highway' },
  { value: 'population', label: 'Largest population' },
];

const BASIS_OPTIONS = [
  { value: 'settlements', label: 'Villages' },
  { value: 'population', label: 'People' },
];

const PAGE_SIZE = 50;

function roadHealthOf(s) {
  return s.nearest_health.road_distance_m ?? s.nearest_health.distance_m;
}

export default function AtlasPanel({
  districts,
  districtSlug,
  onSelectDistrict,
  data,
  loading,
  state,
  selectedSettlement,
  onSelectSettlement,
  onClearSettlement,
}) {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState('all');
  const [sortBy, setSortBy] = useState('name');
  const [page, setPage] = useState(1);
  const [limitTick, setLimitTick] = useState(0);
  const detailRef = useRef(null);
  const listRef = useRef(null);
  const flipRef = useRef(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    setQuery('');
    setFilterMode('all');
    setSortBy('name');
    setPage(1);
    flipRef.current = null;
  }, [districtSlug]);

  useEffect(() => {
    if (!selectedSettlement || !detailRef.current) return undefined;
    const id = requestAnimationFrame(() => {
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return () => cancelAnimationFrame(id);
  }, [selectedSettlement?.id]);

  const districtOptions = useMemo(
    () =>
      districts.map((d) => ({
        value: d.slug,
        label: d.name,
        description: `${fmtKm(d.health.median_km)} median to health · ${fmtPopShort(d.population)} people`,
      })),
    [districts]
  );

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    let rows = data.settlements.filter((s) => {
      if (q && !(s.name || '').toLowerCase().includes(q)) return false;
      if (!inBucket(filterMode, s.nearest_health.distance_m)) return false;
      return true;
    });
    if (sortBy === 'health') {
      rows = rows.slice().sort((a, b) => b.nearest_health.distance_m - a.nearest_health.distance_m);
    } else if (sortBy === 'healthRoad') {
      rows = rows.slice().sort((a, b) => roadHealthOf(b) - roadHealthOf(a));
    } else if (sortBy === 'road') {
      rows = rows.slice().sort((a, b) => b.nearest_road.distance_m - a.nearest_road.distance_m);
    } else if (sortBy === 'population') {
      rows = rows.slice().sort((a, b) => (b.population || 0) - (a.population || 0));
    }
    return rows;
  }, [data, query, filterMode, sortBy]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), pageCount);
  const pageRows = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage]
  );

  const captureFlip = () => {
    if (reducedMotion || !listRef.current) return;
    flipRef.current = motion.snapshot(listRef.current.querySelectorAll('[data-settlement-row]'));
  };

  useLayoutEffect(() => {
    const snapshot = flipRef.current;
    if (!snapshot) return;
    flipRef.current = null;
    if (reducedMotion || !listRef.current) return;
    const els = [...listRef.current.querySelectorAll('[data-settlement-row]')];
    motion.play(els, snapshot, {
      duration: motion.duration.settle,
      easing: motion.spring('smooth'),
      reducedMotion,
    });
  }, [pageRows, limitTick, reducedMotion]);

  const changeFilter = (mode) => {
    captureFlip();
    setFilterMode(mode);
    setPage(1);
    setLimitTick((t) => t + 1);
  };

  const changeSort = (value) => {
    captureFlip();
    setSortBy(value);
    setPage(1);
    setLimitTick((t) => t + 1);
  };

  const changePage = (next) => {
    captureFlip();
    setPage(next);
    setLimitTick((t) => t + 1);
    requestAnimationFrame(() => {
      listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const resetFilters = () => {
    captureFlip();
    setQuery('');
    setFilterMode('all');
    setSortBy('name');
    setPage(1);
    setLimitTick((t) => t + 1);
  };

  const toggleBucket = (key) => {
    changeFilter(filterMode === key ? 'all' : key);
  };

  return (
    <Stack gap={4}>
      <Stack gap={2}>
        <Stack direction="row" align="center" justify="space-between" gap={2}>
          <Text variant="caption-1" tone="secondary" weight="semibold" className="omi-eyebrow">
            District atlas
          </Text>
          <span className="omi-kbd-hint">
            <Kbd size="sm">/</Kbd>
            <Text variant="caption-2" tone="tertiary">to search</Text>
          </span>
        </Stack>
        <Combobox
          options={districtOptions}
          value={districtSlug}
          onValueChange={(v) => {
            const slug = Array.isArray(v) ? v[0] : v;
            if (slug && slug !== districtSlug) onSelectDistrict(slug, true);
          }}
          searchable
          fullWidth
          placeholder="Search a district — Basti, Hardoi, Varanasi…"
          aria-label="District"
        />
        {loading ? <Progress indeterminate size="sm" tone="tint" aria-label="Loading district" /> : null}
      </Stack>

      {data ? (
        <>
          <ReportCard
            key={data.district_slug}
            data={data}
            state={state}
            filterMode={filterMode}
            onToggleBucket={toggleBucket}
          />

          {selectedSettlement ? (
            <div ref={detailRef} key={String(selectedSettlement.id)} className="omi-detail-pop">
              <SettlementDetail
                settlement={selectedSettlement}
                districtName={data.district}
                onClose={onClearSettlement}
              />
            </div>
          ) : null}

          <Stack gap={3} className="omi-settle-section">
            <Stack direction="row" align="center" justify="space-between" gap={2}>
              <Text variant="caption-1" tone="secondary" weight="semibold" className="omi-eyebrow">
                Settlements
              </Text>
              <Text variant="caption-2" tone="tertiary">
                {fmtInt(filtered.length)} match · {fmtInt(data.settlement_count)} mapped
              </Text>
            </Stack>

            <SearchField
              value={query}
              onValueChange={(v) => {
                setQuery(v);
                setPage(1);
              }}
              placeholder="Filter by village or town name…"
              size="sm"
              fullWidth
              clearLabel="Clear filter"
              cancelable={false}
              aria-label="Filter settlements by name"
            />

            <SegmentedControl
              options={FILTER_OPTIONS}
              value={filterMode}
              onValueChange={(v) => changeFilter(v)}
              size="sm"
              fullWidth
              aria-label="Filter by straight-line distance to nearest health facility"
            />

            <Stack direction="row" align="center" justify="space-between" gap={2} className="omi-sort-row">
              <Text variant="footnote" tone="secondary">
                {sortBy === 'name'
                  ? 'Sorted A → Z'
                  : sortBy === 'health'
                    ? 'Farthest from health (straight line)'
                    : sortBy === 'healthRoad'
                      ? 'Farthest from health (road)'
                      : sortBy === 'road'
                        ? 'Farthest from a highway'
                        : 'Largest population first'}
              </Text>
              <div className="omi-sort-select">
                <Select
                  options={SORT_OPTIONS}
                  value={sortBy}
                  onValueChange={changeSort}
                  size="sm"
                  aria-label="Sort settlements"
                />
              </div>
            </Stack>

            <div ref={listRef} className="omi-list-wrap">
              {pageRows.length === 0 ? (
                <Card variant="grouped" padding="sm">
                  <EmptyState
                    size="sm"
                    glyph={<RegionGlyph />}
                    title="No settlements match"
                    description="Try a different name, distance filter, or clear the filters."
                    action={<Button size="sm" variant="gray" onClick={resetFilters}>Clear filters</Button>}
                  />
                </Card>
              ) : (
                <List variant="inset" className="omi-settle-list">
                  {pageRows.map((s) => {
                    const active = String(selectedSettlement?.id) === String(s.id);
                    return (
                      <ListRow
                        key={String(s.id)}
                        data-settlement-row={s.id}
                        className={`omi-settle-row${active ? ' is-active' : ''}`}
                        chevron={false}
                        leading={
                          <span
                            className="omi-dot"
                            style={{ background: BUCKETS[bucketIndex(s.nearest_health.distance_m)].color }}
                          />
                        }
                        title={s.name}
                        subtitle={
                          s.source === 'census2011'
                            ? `Pop ${fmtInt(s.population)} · ${s.subdistrict || '—'}`
                            : titleCaseSlug(s.district_slug)
                        }
                        detail={
                          <span
                            className="omi-row-detail"
                            title="H = straight-line km to nearest mapped health facility · R = km to nearest arterial road"
                          >
                            <b>H</b> {fmtMetersAsKm(s.nearest_health.distance_m)}
                            <i>·</i>
                            <b>R</b> {fmtMetersAsKm(s.nearest_road.distance_m)}
                          </span>
                        }
                        onClick={() => onSelectSettlement(s.id)}
                      />
                    );
                  })}
                </List>
              )}
            </div>

            {filtered.length > 0 ? (
              <Stack direction="row" align="center" justify="space-between" gap={2} className="omi-pager-row">
                <Text variant="caption-2" tone="tertiary">
                  {fmtInt((safePage - 1) * PAGE_SIZE + 1)}–{fmtInt(Math.min(safePage * PAGE_SIZE, filtered.length))} of{' '}
                  {fmtInt(filtered.length)}
                </Text>
                {pageCount > 1 ? (
                  <Pagination
                    compact
                    page={safePage}
                    pageCount={pageCount}
                    onPageChange={changePage}
                    size="sm"
                    aria-label="Settlement pages"
                  />
                ) : null}
              </Stack>
            ) : null}
          </Stack>
        </>
      ) : null}
    </Stack>
  );
}

function RegionGlyph() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z" strokeLinejoin="round" />
      <path d="M9 4v13M15 6.5v13" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
function ReportCard({ data, state, filterMode, onToggleBucket }) {
  const a = data.analytics;
  const [basis, setBasis] = useState('settlements');
  const sh = state.analytics.health;
  const shr = state.analytics.health_road;
  const rank = rankAmongAll(state, data.district_slug);
  const totalDistricts = state.districts.length;

  const named = data.named_settlement_count ?? data.settlement_count;
  const hr = a.health_road || {};
  const pwh = a.population_weighted?.health || {};
  const pwhr = a.population_weighted?.health_road || {};

  const healthDiff = Number((a.health.median_km - sh.median_km).toFixed(1));
  const roadDiff = hr.median_km != null ? Number((hr.median_km - (shr.median_km ?? 0)).toFixed(1)) : 0;
  const withinDiff = Number((a.health.pct_within_5km - sh.pct_within_5km).toFixed(1));
  const withinRoadDiff = hr.pct_within_5km != null && shr.pct_within_5km != null
    ? Number((hr.pct_within_5km - shr.pct_within_5km).toFixed(1))
    : 0;

  const dir = (diff) => (diff > 0.049 ? 'up' : diff < -0.049 ? 'down' : 'flat');
  const vs = (diff) => (Math.abs(diff) < 0.05 ? 'same as UP' : `${Math.abs(diff).toFixed(1)} km vs UP`);
  const vsp = (diff) => (Math.abs(diff) < 0.05 ? 'same as UP' : `${Math.abs(diff).toFixed(1)} pp`);

  // distribution shares (villages or people)
  const villageCounts = [0, 0, 0, 0];
  const popCounts = [0, 0, 0, 0];
  for (const s of data.settlements) {
    const bi = bucketIndex(s.nearest_health.distance_m);
    villageCounts[bi] += 1;
    popCounts[bi] += s.population || 0;
  }
  const shares = basis === 'population' && popCounts.some(Boolean) ? popCounts : villageCounts;
  const shareTotal = shares.reduce((x, y) => x + y, 0) || 1;

  const beyond5Road = hr.beyond_5km ?? 0;
  const pctBeyond5Road = hr.pct_within_5km != null ? (100 - hr.pct_within_5km).toFixed(1) : null;
  const popBeyond5Road = pwhr.pct_within_5km != null ? (100 - pwhr.pct_within_5km).toFixed(1) : null;

  return (
    <Card variant="elevated" padding="md" className="omi-report omi-card-enter">
      <Stack gap={3}>
        <Stack direction="row" align="center" justify="space-between" gap={2}>
          <Heading level={2} size="title-2">{data.district}</Heading>
          <Stack direction="row" align="center" gap={1}>
            <Tag tone="neutral" size="sm">{data.lgd_code ? `LGD ${data.lgd_code}` : titleCaseSlug(data.district_slug)}</Tag>
            <Text variant="caption-2" tone="secondary" weight="semibold" className="omi-rank-note">
              #{rank} of {totalDistricts} by median distance
            </Text>
          </Stack>
        </Stack>

        <div className="omi-tiles-tray">
          <div className="omi-tiles">
            <StatTile
              label="Median to health"
              value={Number(a.health.median_km).toFixed(1)}
              unit="km"
              delta={vs(healthDiff)}
              direction={dir(healthDiff)}
              invertDelta
              icon={<IoMedkitOutline />}
              gradient="red"
            />
            <StatTile
              label="Median by road"
              value={hr.median_km != null ? Number(hr.median_km).toFixed(1) : '—'}
              unit="km"
              delta={hr.median_km != null ? vs(roadDiff) : undefined}
              direction={dir(roadDiff)}
              invertDelta
              icon={<IoNavigateOutline />}
              gradient="orange"
            />
            <StatTile
              label="Within 5 km"
              value={Number(a.health.pct_within_5km).toFixed(1)}
              unit="%"
              delta={vsp(withinDiff)}
              direction={dir(withinDiff)}
              icon={<IoShieldCheckmarkOutline />}
              gradient="green"
            />
            <StatTile
              label="By road ≤ 5 km"
              value={hr.pct_within_5km != null ? Number(hr.pct_within_5km).toFixed(1) : '—'}
              unit="%"
              delta={hr.pct_within_5km != null ? vsp(withinRoadDiff) : undefined}
              direction={dir(withinRoadDiff)}
              icon={<IoTrailSignOutline />}
              gradient="teal"
            />
          </div>
        </div>

        <div className="omi-pop-strip">
          <div className="omi-pop-cell">
            <Text variant="caption-2" tone="secondary" weight="semibold" className="omi-pop-label">Population (2011)</Text>
            <Text variant="title-3" weight="bold" className="omi-pop-value" title={fmtInt(data.population)}>
              {fmtPopShort(data.population)}
            </Text>
          </div>
          <div className="omi-pop-cell">
            <Text variant="caption-2" tone="secondary" weight="semibold" className="omi-pop-label">People ≤ 5 km</Text>
            <Text variant="title-3" weight="bold" className="omi-pop-value">
              {pwh.pct_within_5km != null ? `${pwh.pct_within_5km}%` : '—'}
              <small> straight{pwhr.pct_within_5km != null ? ` · ${pwhr.pct_within_5km}% road` : ''}</small>
            </Text>
          </div>
          <div className="omi-pop-cell">
            <Text variant="caption-2" tone="secondary" weight="semibold" className="omi-pop-label">Villages</Text>
            <Text variant="title-3" weight="bold" className="omi-pop-value">
              {fmtInt(data.census_village_count ?? named)}
            </Text>
          </div>
        </div>

        <div className="omi-dist">
          <div className="omi-dist-head">
            <Text variant="caption-2" tone="secondary" weight="semibold">
              Distance to nearest health facility
            </Text>
            <SegmentedControl
              options={BASIS_OPTIONS}
              value={basis}
              onValueChange={setBasis}
              size="sm"
              aria-label="Distribution basis"
            />
          </div>
          <div className="omi-dist-bar">
            {BUCKETS.map((b, i) => {
              const value = shares[i];
              if (!value) return null;
              const pct = (value / shareTotal) * 100;
              const active = filterMode === b.key;
              const countLabel = basis === 'population' ? `${fmtInt(popCounts[i])} people` : `${fmtInt(villageCounts[i])} villages`;
              return (
                <button
                  key={b.key}
                  type="button"
                  className={`omi-dist-seg${active ? ' is-active' : ''}`}
                  style={{ width: `${pct}%`, background: b.color }}
                  title={`${b.label}: ${countLabel} (${pct.toFixed(1)}%) — click to filter`}
                  aria-label={`${b.label}: ${countLabel}, ${pct.toFixed(1)} percent`}
                  aria-pressed={active}
                  onClick={() => onToggleBucket(b.key)}
                />
              );
            })}
          </div>
          <div className="omi-dist-legend">
            {BUCKETS.map((b, i) => {
              const pct = (shares[i] / shareTotal) * 100;
              const active = filterMode === b.key;
              return (
                <button
                  key={b.key}
                  type="button"
                  className={`omi-dist-item${active ? ' is-active' : ''}`}
                  onClick={() => onToggleBucket(b.key)}
                >
                  <i style={{ background: b.color }} />
                  <b>{pct.toFixed(0)}%</b> {b.label}
                </button>
              );
            })}
          </div>
        </div>

        <NoticeBar
          tone={beyond5Road > 0 ? 'warning' : 'success'}
          icon={beyond5Road > 0 ? <IoAlertCircleOutline /> : <IoCheckmark />}
        >
          {beyond5Road > 0
            ? `${fmtInt(beyond5Road)} villages (${pctBeyond5Road}%) are more than 5 km by road from a mapped health facility${popBeyond5Road ? ` — ${popBeyond5Road}% of people here` : ''}.`
            : 'Every mapped settlement is within 5 km by road of a mapped health facility.'}
        </NoticeBar>
      </Stack>
    </Card>
  );
}

// May UI Statistic card (SF Rounded numerals, delta arrow on a spring) +
// IconTile slot — the Health-widget shape.
function StatTile({ label, value, unit, delta, direction, invertDelta, icon, gradient }) {
  return (
    <Statistic
      variant="card"
      size="sm"
      label={label}
      value={value}
      unit={unit}
      delta={delta}
      direction={direction}
      invertDelta={invertDelta}
      className="omi-stat-tile"
      trailing={
        <IconTile gradient={gradient} size="sm">
          {icon}
        </IconTile>
      }
    />
  );
}

// ---------------------------------------------------------------------------
function SettlementDetail({ settlement: s, districtName, onClose }) {
  const h = s.nearest_health;
  const r = s.nearest_road;
  return (
    <Card variant="elevated" padding="md" className="omi-detail">
      <Stack gap={3}>
        <Stack direction="row" align="flex-start" justify="space-between" gap={2}>
          <Stack gap={1}>
            <Heading level={3} size="title-3">{s.name}</Heading>
            <Text variant="footnote" tone="secondary">
              {settlementSourceLabel(s)}
            </Text>
            <Text variant="footnote" tone="tertiary" mono>
              {s.coords[0].toFixed(4)}° N, {s.coords[1].toFixed(4)}° E · {s.source === 'census2011' ? `Census ${s.id}` : `OSM ${s.id}`}
            </Text>
          </Stack>
          <Stack direction="row" align="center" gap={1}>
            <Tag tone="neutral" size="sm">{s.type}</Tag>
            <Button
              variant="plain"
              size="sm"
              onClick={onClose}
              aria-label="Close settlement details"
              leadingIcon={<IoClose />}
            >
              Close
            </Button>
          </Stack>
        </Stack>

        <Stack gap={2}>
          <div className="omi-fact-row">
            <IconTile gradient="red" size="sm"><IoMedkitOutline /></IconTile>
            <span className="omi-fact-text">
              <span className="omi-fact-title">{h.name || 'Unnamed health facility'}</span>
              <span className="omi-fact-sub">Nearest mapped facility · {h.type.replace(/_/g, ' ')}</span>
            </span>
            <span className="omi-fact-val">
              <span>{fmtMetersAsKm(h.distance_m)}</span>
              <small>{h.road_distance_m != null ? `${fmtMetersAsKm(h.road_distance_m)} by road` : 'straight line'}</small>
            </span>
          </div>
          <div className="omi-fact-row">
            <IconTile gradient="blue" size="sm"><IoTrailSignOutline /></IconTile>
            <span className="omi-fact-text">
              <span className="omi-fact-title">{r.ref || `${r.grade} road`}</span>
              <span className="omi-fact-sub">Nearest arterial road · {r.grade}</span>
            </span>
            <span className="omi-fact-val">
              <span>{fmtMetersAsKm(r.distance_m)}</span>
              <small>straight line</small>
            </span>
          </div>
        </Stack>

        <Text variant="caption-2" tone="tertiary">
          In {districtName}. Dashed map lines show straight-line distances — road distance is an approximate OSM-graph shortest path.
        </Text>
      </Stack>
    </Card>
  );
}
