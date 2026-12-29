#!/usr/bin/env python3
"""
OpenMapIndia — prepare Census 2011 village points for Uttar Pradesh.

Source: India Geodata "Census_Villages.parquet" (Census of India 2011 village
boundaries; CC0 per the dataset README, https://yashveeeeeeer.github.io/india-geodata/datasets/census-2011/).

Downloads the parquet into data/raw/ if missing (git-ignored), keeps only
Uttar Pradesh villages whose LGD district code matches one of the 75 districts
in our OSM extract, and writes a compact gzipped JSON used by build_up.py.

Output: data/up_census_2011.json.gz
"""
from __future__ import annotations

import gzip
import json
import os
import time
import urllib.request
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[1]
SOURCE_URL = "https://github.com/yashveeeeeeer/india-geodata/releases/download/census/2011/Census_Villages.parquet"
RAW = ROOT / "data" / "raw" / "census_villages.parquet"
OUT = ROOT / "data" / "up_census_2011.json.gz"


def main():
    t0 = time.time()
    if not RAW.exists():
        RAW.parent.mkdir(parents=True, exist_ok=True)
        print(f"Downloading {SOURCE_URL} ...", flush=True)
        urllib.request.urlretrieve(SOURCE_URL, RAW)
    print(f"Source parquet: {RAW} ({RAW.stat().st_size/1e6:.1f} MB)", flush=True)

    # district LGD codes from our OSM extract
    import pickle
    with gzip.open(ROOT / "data" / "up_extract.pkl.gz", "rb") as f:
        ex = pickle.load(f)
    lgd_to_slug = {str(d["lgd"]): d["slug"] for d in ex["districts"] if d["lgd"]}
    print(f"OSM districts with LGD codes: {len(lgd_to_slug)}", flush=True)

    con = duckdb.connect()
    rows = con.execute(
        f"""
        SELECT vilcode11, vilname, sdtname, DT_LGD::VARCHAR, Lat, Long, t_pop2011
        FROM read_parquet('{RAW}')
        WHERE stcode11 = '09'
          AND Lat IS NOT NULL AND Long IS NOT NULL
          AND Lat BETWEEN 23.5 AND 31.0 AND Long BETWEEN 76.5 AND 85.0
        """
    ).fetchall()

    out = []
    skipped_lgd = 0
    for code, name, subdistrict, lgd, lat, lon, pop in rows:
        slug = lgd_to_slug.get(str(lgd))
        if not slug:
            skipped_lgd += 1
            continue
        name = (name or "").strip()
        if not name:
            continue
        out.append(
            {
                "id": str(code),
                "name": name,
                "subdistrict": (subdistrict or "").strip(),
                "district_slug": slug,
                "lgd": str(lgd),
                "lat": round(float(lat), 6),
                "lon": round(float(lon), 6),
                "population": int(pop or 0),
            }
        )
    print(f"UP census villages kept: {len(out):,} (skipped unmatched LGD: {skipped_lgd})", flush=True)
    print(f"Total population: {sum(r['population'] for r in out):,}", flush=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUT, "wt", encoding="utf-8", compresslevel=6) as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {OUT} ({OUT.stat().st_size/1e6:.1f} MB) in {time.time()-t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
