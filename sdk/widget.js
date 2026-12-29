/**
 * OpenMapIndia embeddable district card — zero dependencies, Shadow DOM.
 *
 *   <script type="module" src="https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/sdk/widget.js"></script>
 *   <openmapindia-district slug="basti"></openmapindia-district>
 *
 * Optional attributes: slug (default "basti"), base-url (default jsDelivr CDN),
 * accent (brand colour), no-attribution (hide footer attribution — only if you
 * show "© OpenStreetMap contributors" elsewhere).
 */
// Pinned to the schema release this widget targets; override with base-url.
const DEFAULT_BASE =
  "https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.0/api/v1";

const fmtInt = (n) => (n == null ? "—" : Number(n).toLocaleString("en-IN"));
const fmtKm = (v, d = 1) =>
  v == null || Number.isNaN(Number(v)) ? "—" : `${Number(v).toFixed(d)} km`;
const pct = (v) => (v == null ? "—" : `${Number(v).toFixed(1)}%`);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const STYLES = `
:host { display: block; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: var(--omi-fg, #1c1917); }
.card {
  --omi-accent: var(--omi-accent-override, #c2410c);
  background: var(--omi-bg, #ffffff);
  border-radius: 22px;
  padding: 20px;
  box-shadow: 0 1px 0 rgba(0,0,0,.04), 0 18px 40px -24px rgba(0,0,0,.25), 0 0 0 1px rgba(0,0,0,.05);
  max-width: 420px;
}
.head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
h3 { margin: 0; font-size: 22px; letter-spacing: -0.02em; font-weight: 700; }
.state { margin: 3px 0 0; font-size: 12.5px; color: var(--omi-muted, #6b6257); }
.pill { font-size: 10.5px; font-weight: 700; color: var(--omi-accent); background: color-mix(in srgb, var(--omi-accent) 12%, transparent); padding: 4px 9px; border-radius: 99px; white-space: nowrap; }
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 16px; }
.tile { background: var(--omi-tile, #f5f3ef); border-radius: 14px; padding: 11px 12px; min-width: 0; }
.k { font-size: 9.5px; font-weight: 700; letter-spacing: .055em; text-transform: uppercase; color: var(--omi-muted, #6b6257); }
.v { margin-top: 3px; font-size: 21px; font-weight: 700; letter-spacing: -0.035em; font-variant-numeric: tabular-nums; white-space: nowrap; }
.v small { font-size: 11px; font-weight: 600; color: var(--omi-muted, #6b6257); letter-spacing: 0; margin-left: 2px; }
.s { font-size: 10.5px; color: var(--omi-muted, #6b6257); margin-top: 2px; line-height: 1.3; }
.bar { display: flex; height: 8px; border-radius: 99px; overflow: hidden; gap: 2px; margin-top: 16px; background: #eae5dd; }
.bar i { display: block; height: 100%; }
.legend { display: flex; flex-wrap: wrap; gap: 3px 10px; font-size: 10px; color: var(--omi-muted, #6b6257); margin-top: 6px; }
.legend span { display: inline-flex; align-items: center; gap: 4px; }
.dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
.foot { display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-top: 14px; padding-top: 10px; border-top: 1px solid rgba(120,120,128,.18); font-size: 10px; color: var(--omi-muted, #6b6257); }
.foot a { color: inherit; text-decoration: none; font-weight: 600; }
.foot a:hover { text-decoration: underline; }
.skeleton { height: 168px; border-radius: 16px; background: linear-gradient(90deg, #f0ede8 25%, #f8f6f2 37%, #f0ede8 63%); background-size: 400% 100%; animation: shimmer 1.4s ease infinite; }
.err { font-size: 12.5px; color: #b91c1c; }
@keyframes shimmer { 0% { background-position: 100% 0; } 100% { background-position: 0 0; } }
@media (prefers-color-scheme: dark) {
  :host { --omi-fg: #f5f5f4; --omi-muted: #a8a29e; }
  .card { --omi-bg: #1c1917; --omi-tile: #292524; box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 18px 40px -22px rgba(0,0,0,.7); }
  .bar { background: #3a3532; }
  .skeleton { background: linear-gradient(90deg, #292524 25%, #332f2c 37%, #292524 63%); background-size: 400% 100%; }
}
@media (prefers-reduced-motion: reduce) { .skeleton { animation: none; } }
`;

const BUCKETS = [
  { max: 2000, color: "#15803d" },
  { max: 5000, color: "#ca8a04" },
  { max: 10000, color: "#ea580c" },
  { max: Infinity, color: "#b91c1c" },
];

export class OpenMapIndiaDistrict extends HTMLElement {
  static get observedAttributes() {
    return ["slug", "base-url", "accent", "no-attribution"];
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._cache = new Map();
    this._renderLoading();
  }

  connectedCallback() {
    this._load();
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) return;
    if (this.isConnected) this._load();
  }

  get slug() {
    return (this.getAttribute("slug") || "basti").toLowerCase();
  }

  get baseUrl() {
    return (this.getAttribute("base-url") || DEFAULT_BASE).replace(/\/+$/, "");
  }

  async _json(path) {
    if (this._cache.has(path)) return this._cache.get(path);
    const res = await fetch(`${this.baseUrl}/${path}`);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const data = await res.json();
    this._cache.set(path, data);
    return data;
  }

  async _load() {
    this._renderLoading();
    try {
      const [district, state] = await Promise.all([
        this._json(`districts/uttar_pradesh/${this.slug}.json`),
        this._json("states/uttar_pradesh.json"),
      ]);
      const row = state.districts.find((d) => d.slug === this.slug);
      this._render(district, row, state);
    } catch (err) {
      this._renderError(err);
    }
  }

  _root() {
    const accent = this.getAttribute("accent");
    return `<style>:host{--omi-accent-override:${accent ? esc(accent) : "#c2410c"};}${STYLES}</style>`;
  }

  _renderLoading() {
    this.shadowRoot.innerHTML = `${this._root()}<div class="card"><div class="skeleton" aria-label="Loading district card"></div></div>`;
  }

  _renderError(err) {
    this.shadowRoot.innerHTML = `${this._root()}<div class="card"><div class="err">Could not load district “${esc(this.slug)}”. ${esc(err.message || "")}</div></div>`;
  }

  _render(d, row, state) {
    const a = d.analytics;
    const h = a.health;
    const hr = a.health_road || {};
    const pw = a.population_weighted?.health || {};
    const pwr = a.population_weighted?.health_road || {};
    const roads = a.roads;
    const counts = [0, 0, 0, 0];
    for (const s of d.settlements) {
      const m = s.nearest_health.distance_m;
      const idx = BUCKETS.findIndex((b) => m <= b.max);
      counts[idx < 0 ? 3 : idx] += s.population || 0;
    }
    const total = counts.reduce((x, y) => x + y, 0) || 1;
    const beyond5Road = hr.beyond_5km ?? 0;
    const attr = this.hasAttribute("no-attribution")
      ? `<span>OpenMapIndia v${esc(d.version)}</span>`
      : `<span>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · Census 2011</span>
         <a href="https://github.com/maniratansingh/open-map-india" target="_blank" rel="noopener">OpenMapIndia</a>`;

    this.shadowRoot.innerHTML = `${this._root()}
      <div class="card">
        <div class="head">
          <div>
            <h3>${esc(d.district)}</h3>
            <p class="state">Uttar Pradesh · ${fmtInt(d.census_village_count)} villages · ${fmtInt(d.population)} people</p>
          </div>
          <span class="pill">${d.lgd_code ? `LGD ${esc(d.lgd_code)}` : "UP"}</span>
        </div>
        <div class="tiles">
          <div class="tile">
            <div class="k">Median to health</div>
            <div class="v">${Number(h.median_km).toFixed(1)}<small>km</small></div>
            <div class="s">${fmtKm(hr.median_km)} by road</div>
          </div>
          <div class="tile">
            <div class="k">People ≤ 5 km</div>
            <div class="v">${pct(pw.pct_within_5km)}</div>
            <div class="s">${pct(pwr.pct_within_5km)} by road</div>
          </div>
          <div class="tile">
            <div class="k">Beyond 5 km by road</div>
            <div class="v">${fmtInt(beyond5Road)}<small>villages</small></div>
            <div class="s">${hr.pct_within_5km != null ? (100 - hr.pct_within_5km).toFixed(1) : "—"}% of villages</div>
          </div>
          <div class="tile">
            <div class="k">Median to highway</div>
            <div class="v">${Number(roads.median_km).toFixed(1)}<small>km</small></div>
            <div class="s">${pct(roads.pct_within_5km)} of villages ≤ 5 km</div>
          </div>
        </div>
        <div class="bar" role="img" aria-label="People by distance to nearest health facility">
          ${BUCKETS.map((b, i) => counts[i] ? `<i style="width:${((counts[i] / total) * 100).toFixed(2)}%;background:${b.color}" title="${fmtInt(counts[i])} people"></i>` : "").join("")}
        </div>
        <div class="legend">
          <span><i class="dot" style="background:#15803d"></i>≤ 2 km</span>
          <span><i class="dot" style="background:#ca8a04"></i>2–5 km</span>
          <span><i class="dot" style="background:#ea580c"></i>5–10 km</span>
          <span><i class="dot" style="background:#b91c1c"></i>&gt; 10 km</span>
        </div>
        <div class="foot">${attr}</div>
      </div>`;
  }
}

if (typeof customElements !== "undefined" && !customElements.get("openmapindia-district")) {
  customElements.define("openmapindia-district", OpenMapIndiaDistrict);
}

export function mountDistrictCard(el, { slug = "basti", baseUrl } = {}) {
  const node = document.createElement("openmapindia-district");
  node.setAttribute("slug", slug);
  if (baseUrl) node.setAttribute("base-url", baseUrl);
  el.appendChild(node);
  return node;
}

export default OpenMapIndiaDistrict;
