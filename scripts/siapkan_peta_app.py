"""Batas 27 kab/kota Jawa Barat yang disederhanakan untuk peta pydeck di aplikasi Streamlit. Hasilnya ikut di-commit.

Sumber: geoBoundaries IDN ADM2 (BPS, WFP, OCHA ROAP; CC BY 3.0 IGO), berkas yang sama dengan peta situs web
(diunduh oleh scripts/siapkan_peta_web.py ke data/raw/_cache_peta).

    python scripts/siapkan_peta_app.py
"""
import json
from pathlib import Path

from siapkan_peta_web import CACHE, KAB_JABAR, KOTA_JABAR, nama_lengkap, rdp

ROOT = Path(__file__).resolve().parents[1]
EPS = 0.0025  # sekitar 280 m


def main():
    geob = json.loads((CACHE / "geoBoundaries-IDN-ADM2_simplified.geojson").read_bytes())
    fitur = []
    for f in geob["features"]:
        nm = f["properties"]["shapeName"]
        if nm not in KAB_JABAR + KOTA_JABAR:
            continue
        g = f["geometry"]
        poli = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        hasil = []
        for p in poli:
            cincin = [[[round(x, 4), round(y, 4)] for x, y in rdp([tuple(t) for t in c], EPS)] for c in p]
            cincin = [c for c in cincin if len(c) >= 4]
            if cincin:
                hasil.append(cincin)
        fitur.append({"type": "Feature", "properties": {"nama": nama_lengkap(nm)},
                      "geometry": {"type": "MultiPolygon", "coordinates": hasil}})
    assert len(fitur) == 27, len(fitur)
    keluar = ROOT / "assets" / "jabar_kabkota.geojson"
    keluar.write_text(json.dumps({"type": "FeatureCollection", "features": fitur}, separators=(",", ":")),
                      encoding="utf-8")
    print(f"{keluar.name}: {keluar.stat().st_size / 1e3:.0f} KB")


if __name__ == "__main__":
    main()
