// Nearest settlement + district report card, in ~15 lines.
// Run: node examples/nearest.mjs
//
// In a browser or bundled app you can import straight from jsDelivr:
//   import { OpenMapIndia } from "https://cdn.jsdelivr.net/gh/maniratansingh/open-map-india@v2.1.1/sdk/index.js";
import { OpenMapIndia } from "../sdk/index.js";

// Defaults to the jsDelivr CDN of the repo; set OMI_BASE_URL to use a local checkout.
const omi = process.env.OMI_BASE_URL
  ? new OpenMapIndia({ baseUrl: process.env.OMI_BASE_URL })
  : new OpenMapIndia();

// 1) Which settlement is closest to this GPS point? (e.g. an ambulance / delivery van)
const here = await omi.findNearestSettlement(26.8500, 82.8500);
console.log("Nearest settlement:", here.name, `(${here.type}, ${here.districtSlug})`, `pop ${here.population?.toLocaleString("en-IN")}`, `${here.distanceKm} km away`);
console.log("Nearest mapped health facility:", (here.healthDistanceM / 1000).toFixed(1), "km straight-line /", here.healthRoadDistanceM != null ? (here.healthRoadDistanceM / 1000).toFixed(1) + " km by road" : "road n/a");
console.log("Distance to nearest arterial road:", (here.roadDistanceM / 1000).toFixed(1), "km");

// 2) District report card
const district = await omi.getDistrict(here.districtSlug);
console.log(`\n${district.district}: ${district.settlement_count} settlements`);
console.log("Median health-facility distance:", district.analytics.health.median_km, "km straight /", district.analytics.health_road.median_km, "km by road");
console.log("Beyond 5 km by road:", district.analytics.health_road.beyond_5km, "villages");
console.log("People within 5 km:", district.analytics.population_weighted.health.pct_within_5km + "% straight /", district.analytics.population_weighted.health_road.pct_within_5km + "% road");
console.log("Median arterial-road distance:", district.analytics.roads.median_km, "km");

// 3) Most isolated districts in Uttar Pradesh
const state = await omi.getState();
console.log("\nMost isolated districts (median distance to a health facility):");
for (const d of state.rankings.most_isolated_districts.slice(0, 5)) {
  console.log(` - ${d.name}: ${d.median_health_km} km (${d.settlements} settlements)`);
}
