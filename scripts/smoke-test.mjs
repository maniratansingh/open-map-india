#!/usr/bin/env node
// End-to-end smoke test for the JS SDK against the local api/ tree.
// Serves the repo root over a temporary localhost HTTP server and exercises
// the same code path a browser/Node developer would use.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { OpenMapIndia, distanceMeters } from "../sdk/index.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIME = { ".json": "application/json", ".geojson": "application/json", ".js": "text/javascript" };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT) || !existsSync(file)) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch (err) {
    res.writeHead(500);
    res.end(String(err));
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/api/v1`;

let failures = 0;
function check(name, cond, extra = "") {
  if (cond) {
    console.log(`ok   ${name}${extra ? " — " + extra : ""}`);
  } else {
    console.error(`FAIL ${name}${extra ? " — " + extra : ""}`);
    failures++;
  }
}

try {
  const omi = new OpenMapIndia({ baseUrl });

  const index = await omi.getIndex();
  check("getIndex coverage", index.coverage.states.includes("uttar_pradesh"));
  check("getIndex counts", index.stats.districts > 0 && index.stats.settlements > 0,
    `${index.stats.districts} districts, ${index.stats.settlements} settlements`);

  const districts = await omi.listDistricts();
  check("listDistricts", districts.length === index.stats.districts, `${districts.length} districts`);

  const found = await omi.searchDistricts("basti");
  check("searchDistricts('basti')", found.some((d) => d.slug === "basti"));

  const basti = await omi.getDistrict("basti");
  check("getDistrict('basti')", basti.settlements.length === basti.settlement_count && basti.settlement_count > 10,
    `${basti.settlements.length} settlements, median health ${basti.analytics.health.median_km} km`);

  const state = await omi.getState();
  check("getState rankings", state.rankings.most_isolated_districts.length > 0);

  const lit = await omi.findNearestSettlement(26.797313, 82.718401);
  check("findNearestSettlement(Basti city)",
    lit && lit.distanceKm < 15 && typeof lit.name === "string",
    lit ? `${lit.name} (${lit.districtSlug}) ${lit.distanceKm} km` : "null");

  const first = basti.settlements[0];
  const hits = await omi.searchSettlements(first.name.slice(0, 4), { districtSlug: "basti", limit: 5 });
  check("searchSettlements in basti", Array.isArray(hits) && hits.length > 0, `${hits.length} hits`);

  const exact = await omi.findSettlement(lit.name, lit.districtSlug);
  check("findSettlement by name", exact !== null);

  const near = await omi.findSettlementsNear(26.797313, 82.718401, 25);
  check("findSettlementsNear", Array.isArray(near) && near.length > 0 && near[0].distanceM <= 25000,
    `${near.length} within 25 km, nearest ${near[0]?.name}`);

  const district = await omi.findDistrict(26.797313, 82.718401);
  check("findDistrict(Basti city)", district && district.slug === "basti", district ? district.name : "null");

  const underserved = await omi.underservedSettlements({ minHealthKm: 5, limit: 10 });
  check("underservedSettlements", Array.isArray(underserved) && underserved.every((s) => s.healthDistanceM >= 5000),
    `${underserved.length} rows`);

  const underservedRoad = await omi.underservedSettlements({ minHealthKm: 5, metric: "road", limit: 10 });
  check("underservedSettlements (road)", underservedRoad.length > 0 && underservedRoad.every((s) => s.healthRoadDistanceM >= 5000),
    `${underservedRoad.length} rows, top ${(underservedRoad[0]?.healthRoadDistanceM / 1000).toFixed(1)} km`);

  const bboxHits = await omi.findSettlementsInBBox(26.75, 82.65, 26.95, 82.85, { limit: 50 });
  check("findSettlementsInBBox", Array.isArray(bboxHits) && bboxHits.length > 0,
    `${bboxHits.length} in Basti bbox`);

  check("named settlements have population", near[0]?.name && (near[0]?.population === null || typeof near[0]?.population === "number"));
  check("road distance present", typeof near[0]?.healthRoadDistanceM === "number" && near[0].healthRoadDistanceM >= near[0].healthDistanceM * 0.8,
    `${(near[0]?.healthDistanceM / 1000).toFixed(1)} km straight / ${(near[0]?.healthRoadDistanceM / 1000).toFixed(1)} km road`);

  const fresh = await omi.getFreshness();
  check("getFreshness", fresh && fresh.snapshot && fresh.ageDays >= 0, `snapshot ${fresh.snapshot}, ${fresh.ageDays} days old`);

  const allNamed = (await omi.getSettlementsIndex()).every((s) => Boolean(s.name));
  check("all published settlements are named", allNamed);

  const districtsGeo = await omi.getDistrictsGeoJSON();
  check("getDistrictsGeoJSON", districtsGeo.type === "FeatureCollection" && districtsGeo.features.length === districts.length);

  const facilitiesGeo = await omi.getHealthFacilitiesGeoJSON();
  check("getHealthFacilitiesGeoJSON", facilitiesGeo.type === "FeatureCollection" && facilitiesGeo.features.length > 100,
    `${facilitiesGeo.features.length} features`);

  const roadsGeo = await omi.getArterialRoadsGeoJSON();
  check("getArterialRoadsGeoJSON", roadsGeo.type === "FeatureCollection" && roadsGeo.features.length > 100,
    `${roadsGeo.features.length} features`);

  check("distanceMeters sanity", Math.abs(distanceMeters(0, 0, 0, 1) - 111195) < 200);

  const manifest = await omi.getManifest();
  check("getManifest", manifest.counts && Object.keys(manifest.files || {}).length > 50);
} finally {
  server.close();
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll JS SDK smoke checks passed.");
