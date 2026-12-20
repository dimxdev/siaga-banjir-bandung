"""Ambil data cuaca harian 2020-2025 untuk 27 kab/kota di Jawa Barat dari Open-Meteo.

Sumber: Open-Meteo Historical Weather API (reanalisis ERA5 / ERA5-Land), gratis untuk non-komersial.
Koordinat yang dipakai adalah titik perkiraan pusat/ibu kota tiap kab/kota.
Untuk Kab. Bandung sengaja dipakai titik dekat Dayeuhkolot-Baleendah (daerah langganan banjir Citarum).

Jalankan:  python scripts/ambil_hujan_openmeteo.py
Hasil:     data/raw/cuaca_harian_jabar_2020_2025.csv
"""
from pathlib import Path
import json
import time
import urllib.error
import urllib.parse
import urllib.request

import pandas as pd

KABKOTA = {
    "Kabupaten Bogor": (-6.48, 106.83),
    "Kabupaten Sukabumi": (-7.00, 106.70),
    "Kabupaten Cianjur": (-6.82, 107.14),
    "Kabupaten Bandung": (-7.00, 107.61),
    "Kabupaten Garut": (-7.21, 107.90),
    "Kabupaten Tasikmalaya": (-7.36, 108.11),
    "Kabupaten Ciamis": (-7.33, 108.35),
    "Kabupaten Kuningan": (-6.98, 108.48),
    "Kabupaten Cirebon": (-6.76, 108.48),
    "Kabupaten Majalengka": (-6.84, 108.23),
    "Kabupaten Sumedang": (-6.86, 107.92),
    "Kabupaten Indramayu": (-6.33, 108.32),
    "Kabupaten Subang": (-6.57, 107.76),
    "Kabupaten Purwakarta": (-6.56, 107.44),
    "Kabupaten Karawang": (-6.31, 107.30),
    "Kabupaten Bekasi": (-6.25, 107.15),
    "Kabupaten Bandung Barat": (-6.84, 107.49),
    "Kabupaten Pangandaran": (-7.70, 108.49),
    "Kota Bogor": (-6.60, 106.80),
    "Kota Sukabumi": (-6.92, 106.93),
    "Kota Bandung": (-6.91, 107.61),
    "Kota Cirebon": (-6.71, 108.56),
    "Kota Bekasi": (-6.24, 106.99),
    "Kota Depok": (-6.40, 106.82),
    "Kota Cimahi": (-6.87, 107.54),
    "Kota Tasikmalaya": (-7.33, 108.22),
    "Kota Banjar": (-7.37, 108.54),
}

DAILY_VARS = [
    "precipitation_sum",
    "precipitation_hours",
    "temperature_2m_mean",
    "relative_humidity_2m_mean",
    "soil_moisture_0_to_7cm_mean",
]

URL = "https://archive-api.open-meteo.com/v1/archive"
OUT = Path(__file__).resolve().parents[1] / "data" / "raw" / "cuaca_harian_jabar_2020_2025.csv"


CACHE = OUT.parent / "_cache_openmeteo"


def ambil(nama, lat, lon):
    cache_file = CACHE / f"{nama}.csv"
    if cache_file.exists():
        return pd.read_csv(cache_file)
    params = {
        "latitude": lat,
        "longitude": lon,
        "start_date": "2020-01-01",
        "end_date": "2025-12-31",
        "daily": ",".join(DAILY_VARS),
        "timezone": "Asia/Jakarta",
    }
    for percobaan in range(6):
        try:
            with urllib.request.urlopen(URL + "?" + urllib.parse.urlencode(params), timeout=60) as r:
                data = json.load(r)
            break
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            tunggu = 65 * (percobaan + 1)
            print(f"    batas kuota API, tunggu {tunggu} detik...")
            time.sleep(tunggu)
        except (urllib.error.URLError, ConnectionError, TimeoutError) as e:
            print(f"    koneksi bermasalah ({e}), coba lagi 20 detik lagi...")
            time.sleep(20)
    else:
        raise RuntimeError(f"Gagal mengambil {nama}")
    df = pd.DataFrame(data["daily"]).rename(columns={"time": "tanggal"})
    df.insert(1, "kabupaten_kota", nama)
    df.insert(2, "lat", lat)
    df.insert(3, "lon", lon)
    CACHE.mkdir(parents=True, exist_ok=True)
    df.to_csv(cache_file, index=False)
    return df


def main():
    semua = []
    for nama, (lat, lon) in KABKOTA.items():
        semua.append(ambil(nama, lat, lon))
        print(f"OK  {nama}")
        time.sleep(3)  # jangan membanjiri API gratisnya
    df = pd.concat(semua, ignore_index=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUT, index=False)
    print(f"\nTersimpan: {OUT}  ({len(df):,} baris)")


if __name__ == "__main__":
    main()
