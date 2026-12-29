#!/usr/bin/env python3
"""Static integrity checks for the OpenMapIndia api/ tree (no third-party deps)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API = ROOT / "api" / "v1"
MAX_FILE_MB = 25.0
MAX_TOTAL_MB = 250.0

errors: list[str] = []
warnings: list[str] = []


def fail(msg: str):
    errors.append(msg)


def load(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        fail(f"invalid JSON: {path.relative_to(ROOT)} ({exc})")
        return None


def main() -> int:
    if not API.exists():
        print("api/v1 is missing")
        return 1

    manifest = load(API / "manifest.json")
    india = load(API / "india.json")
    search_index = load(API / "search_index.json")
    if not manifest or not india or search_index is None:
        print("\n".join(errors))
        return 1

    # ---- size budgets ------------------------------------------------------
    total = 0
    for p in sorted(API.rglob("*")):
        if not p.is_file():
            continue
        size = p.stat().st_size
        total += size
        mb = size / 1e6
        if mb > MAX_FILE_MB:
            fail(f"file too large: {p.relative_to(ROOT)} = {mb:.1f} MB (max {MAX_FILE_MB})")
        rel = p.relative_to(API).as_posix()
        if rel != "manifest.json":
            if rel not in manifest.get("files", {}):
                fail(f"file missing from manifest: {rel}")
            elif manifest["files"][rel] != size:
                fail(f"manifest size mismatch: {rel}")
    for rel in manifest.get("files", {}):
        if not (API / rel).exists():
            fail(f"manifest lists missing file: {rel}")
    if total / 1e6 > MAX_TOTAL_MB:
        fail(f"api/ total {total / 1e6:.1f} MB exceeds {MAX_TOTAL_MB} MB")
    print(f"api/ size: {total / 1e6:.1f} MB across {len(manifest.get('files', {}))} files")

    # ---- coverage & counts -------------------------------------------------
    coverage = india.get("coverage", {}).get("states", [])
    if not coverage:
        fail("india.json has no coverage states")
    if manifest.get("counts") != india.get("stats"):
        fail("manifest counts != india stats")
    if len(search_index) != india["stats"].get("districts"):
        fail(
            f"search_index has {len(search_index)} districts, india.json says {india['stats'].get('districts')}"
        )
    if india["version"] != "2.1.0":
        warnings.append(f"unexpected data version {india['version']}")

    geo_seen = set()
    for state_slug in coverage:
        state_path = API / "states" / f"{state_slug}.json"
        state = load(state_path)
        if not state:
            fail(f"missing state dossier for {state_slug}")
            continue
        if state["state_slug"] != state_slug:
            fail(f"state slug mismatch in {state_path}")
        if state["settlement_count"] != sum(d["settlements"] for d in state["districts"]):
            fail(f"{state_slug}: state settlement_count != sum of district rows")
        if state["population"] != sum(d["population"] for d in state["districts"]):
            fail(f"{state_slug}: state population != sum of district populations")
        if state["named_settlement_count"] != state["settlement_count"]:
            fail(f"{state_slug}: named_settlement_count != settlement_count")
        if state["settlement_count"] != india["stats"]["settlements"]:
            fail("india stats settlements != state settlement_count")
        if state["census_village_count"] != sum(d.get("census_villages", 0) for d in state["districts"]):
            fail(f"{state_slug}: census_village_count != sum of district census villages")
        for key in ("health", "health_road", "roads", "population_weighted"):
            if key not in state["analytics"]:
                fail(f"{state_slug}: missing analytics.{key}")
        district_slugs = [d["slug"] for d in state["districts"]]
        if len(district_slugs) != len(set(district_slugs)):
            fail(f"{state_slug}: duplicate district slugs")
        if len(district_slugs) != state["districts"].__len__():
            fail("district list mismatch")
        listed = set(district_slugs)
        actual = {p.stem for p in (API / "districts" / state_slug).glob("*.json")}
        if listed != actual:
            fail(
                f"{state_slug}: district files mismatch (missing={sorted(listed - actual)[:5]}, extra={sorted(actual - listed)[:5]})"
            )
        for d in state["districts"]:
            p = API / "districts" / state_slug / f"{d['slug']}.json"
            pkg = load(p)
            if not pkg:
                continue
            if pkg["district_slug"] != d["slug"]:
                fail(f"{p.name}: slug mismatch")
            if pkg["settlement_count"] != len(pkg["settlements"]):
                fail(f"{p.name}: settlement_count != len(settlements)")
            if pkg["health_facility_count"] != len(pkg["health_facilities"]):
                fail(f"{p.name}: health_facility_count != len(health_facilities)")
            if pkg["analytics"]["settlements"] != pkg["settlement_count"]:
                fail(f"{p.name}: analytics.settlements mismatch")
            if pkg.get("census_village_count") != sum(1 for s in pkg["settlements"] if s.get("source") == "census2011"):
                fail(f"{p.name}: census_village_count mismatch")
            if pkg["settlement_count"] == 0:
                fail(f"{p.name}: zero settlements")
            bbox = pkg["bbox"]
            bad = 0
            for s in pkg["settlements"]:
                lat, lon = s["coords"]
                if not s.get("name"):
                    fail(f"{p.name}: unnamed settlement published")
                    break
                if s.get("source") == "census2011" and not isinstance(s.get("population"), int):
                    fail(f"{p.name}: census village without population")
                    break
                if not (bbox[0] - 0.02 <= lon <= bbox[2] + 0.02 and bbox[1] - 0.02 <= lat <= bbox[3] + 0.02):
                    bad += 1
                    if bad == 1:
                        warnings.append(
                            f"{p.name}: settlement outside district bbox e.g. {s['name']} {s['coords']}"
                        )
            if bad > max(3, int(0.01 * pkg["settlement_count"])):
                fail(f"{p.name}: {bad} settlements outside district bbox")
            # nearest facility/road must be within 200 km (UP scale sanity)
            for s in pkg["settlements"][:80]:
                nh = s["nearest_health"]
                if nh["distance_m"] > 200_000:
                    fail(f"{p.name}: implausible nearest_health distance")
                    break
                if "road_distance_m" not in nh:
                    fail(f"{p.name}: nearest_health missing road_distance_m")
                    break
                if nh["road_distance_m"] is not None and nh["road_distance_m"] < nh["distance_m"] * 0.8:
                    fail(f"{p.name}: road distance implausibly shorter than straight line")
                    break
            pw = pkg["analytics"].get("population_weighted") or {}
            if not pw.get("health") or not pw.get("health_road"):
                fail(f"{p.name}: missing population-weighted analytics")

        for suffix in ("districts", "health_facilities", "arterial_roads"):
            gp = API / "geo" / f"{state_slug}_{suffix}.geojson"
            geo = load(gp)
            if not geo:
                continue
            if geo.get("type") != "FeatureCollection" or not geo.get("features"):
                fail(f"{gp.name}: empty or invalid FeatureCollection")
            else:
                print(f"{gp.name}: {len(geo['features']):,} features, {gp.stat().st_size / 1e6:.1f} MB")
            if suffix == "districts":
                fc_names = {f["properties"]["slug"] for f in geo["features"]}
                if fc_names != listed:
                    fail("districts geojson does not match district list")

    # ---- JSON Schema validation (if jsonschema is installed) --------------
    try:
        import jsonschema  # type: ignore
        schema_dir = ROOT / "schema"

        def load_schema(name):
            return json.loads((schema_dir / name).read_text(encoding="utf-8"))

        validator_cls = jsonschema.validators.validator_for(load_schema("india.schema.json"))
        for schema_name, doc_path in (
            ("india.schema.json", API / "india.json"),
            ("manifest.schema.json", API / "manifest.json"),
            ("state.schema.json", API / "states" / "uttar_pradesh.json"),
        ):
            schema = load_schema(schema_name)
            v = validator_cls(schema)
            doc = load(doc_path)
            if doc is not None:
                errs_schema = sorted(v.iter_errors(doc), key=lambda e: e.path)
                for err in errs_schema[:3]:
                    fail(f"schema {schema_name}: {list(err.path)}: {err.message}")
                if not errs_schema:
                    print(f"schema ok: {doc_path.relative_to(ROOT)}")

        d_schema = load_schema("district.schema.json")
        d_val = validator_cls(d_schema)
        district_files = sorted((API / "districts" / "uttar_pradesh").glob("*.json"))
        # every district (structure) + a full settlement-item sample from every 8th district
        for i, fp in enumerate(district_files):
            doc = load(fp)
            if doc is None:
                continue
            if i % 8 == 0:
                errs_schema = sorted(d_val.iter_errors(doc), key=lambda e: e.path)
            else:
                sample = dict(doc)
                sample["settlements"] = doc["settlements"][:3]
                sample["health_facilities"] = doc["health_facilities"][:3]
                errs_schema = sorted(d_val.iter_errors(sample), key=lambda e: e.path)
            for err in errs_schema[:3]:
                fail(f"schema district {fp.name}: {list(err.path)}: {err.message}")
            if errs_schema:
                break
        if not any("schema district" in e for e in errors):
            print("schema ok: district packages (sampled settlement items)")
    except ImportError:
        warnings.append("jsonschema not installed — skipped JSON Schema validation")

    for w in warnings:
        print("warning:", w)
    if errors:
        print("\nFAILED:")
        for e in errors:
            print(" -", e)
        return 1
    print(f"OK — {len(search_index)} districts validated")
    return 0


if __name__ == "__main__":
    sys.exit(main())
