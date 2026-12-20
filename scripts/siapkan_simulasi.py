"""Bahan tab Simulasi di aplikasi Streamlit: batas nilai yang jarang di data latih dan contoh kejadian nyata.

Membaca data/processed/data_gabungan_belum_scaling.csv (hasil notebook 02) dan laporan banjir mentah,
lalu menulis assets/simulasi.json yang ikut di-commit.

    python scripts/siapkan_simulasi.py
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import siaga_inti as inti  # noqa: E402

# Langkah tiap slider di app.py; nilai contoh dibulatkan ke langkah yang sama supaya bisa dimuat ke slider.
LANGKAH = {
    "precipitation_sum": 0.5, "precipitation_hours": 1, "hujan_kemarin": 0.5, "hujan_3hari": 1.0, "hujan_7hari": 1.0,
    "hujan_14hari": 1.0, "hari_hujan_beruntun": 1, "soil_moisture_0_to_7cm_mean": 0.005, "perubahan_tanah_3hari": 0.005,
    "temperature_2m_mean": 0.5, "relative_humidity_2m_mean": 1, "banjir_7hari_terakhir": 1,
}
# Fitur yang diberi catatan bila nilainya melewati persentil 99 data latih.
JARANG = ["precipitation_sum", "hujan_kemarin", "hujan_3hari", "hujan_7hari", "hujan_14hari", "hari_hujan_beruntun",
          "perubahan_tanah_3hari", "relative_humidity_2m_mean", "banjir_7hari_terakhir"]
SUHU_PANAS = 28.0

# Contoh dari data 2025, tahun yang tidak dipakai saat melatih model: (kab/kota, tanggal, judul tombol, status yang diharapkan)
CONTOH = [
    ("Kabupaten Bandung", "2025-12-03", "Sehari sebelum banjir, Kab. Bandung", "Siaga"),
    ("Kota Bandung", "2025-11-02", "Hari hujan di Kota Bandung", "Waspada"),
    ("Kabupaten Bandung", "2025-08-08", "Hari kemarau, Kab. Bandung", "Aman"),
]


def nama_laporan(kab):
    """Nama kab/kota pada data laporan banjir mentah (kebalikan samakan_nama di notebook 02)."""
    if kab == "Kabupaten Bandung Barat":
        return "West_Bandung"
    if kab.startswith("Kota "):
        return kab.removeprefix("Kota ") + "_City"
    return kab.removeprefix("Kabupaten ")


def bulatkan(nilai, langkah):
    if isinstance(langkah, int):
        return int(round(nilai))
    return round(round(nilai / langkah) * langkah, 3)


def main():
    gab = pd.read_csv(ROOT / "data" / "processed" / "data_gabungan_belum_scaling.csv", parse_dates=["tanggal"])
    gab["banjir_hari_ini"] = gab["banjir"]
    gab["banjir_7hari_terakhir"] = gab.groupby("kabupaten_kota")["banjir"].transform(
        lambda s: s.rolling(7, min_periods=1).sum())
    latih = gab[gab.tanggal.dt.year <= 2023]

    jarang = {f: {"p99": round(float(latih[f].quantile(0.99)), 3), "p999": round(float(latih[f].quantile(0.999)), 3)}
              for f in JARANG}
    panas = latih.temperature_2m_mean >= SUHU_PANAS
    suhu = {"batas": SUHU_PANAS, "peluang_panas": round(float(latih.banjir_besok[panas].mean()), 4),
            "peluang_sejuk": round(float(latih.banjir_besok[~panas].mean()), 4)}

    laporan = pd.read_excel(ROOT / "data" / "raw" / "Flood_report_Raw_2020-2025.xlsx")
    laporan["event_date"] = pd.to_datetime(laporan["event_date"]).dt.normalize()
    pre, mdl = inti.muat_artefak(ROOT)

    contoh = []
    for kab, tgl, judul, harapan in CONTOH:
        r = gab[(gab.kabupaten_kota == kab) & (gab.tanggal == tgl)].iloc[0].copy()
        for f, langkah in LANGKAH.items():
            r[f] = bulatkan(r[f], langkah)
        baris = pd.DataFrame([r])
        baris["log_hujan"] = np.log1p(baris.precipitation_sum)
        prob, status = inti.prediksi(baris, pre, mdl)
        assert status[0] == harapan, (kab, tgl, prob[0], status[0])

        besok = pd.Timestamp(tgl) + pd.Timedelta(days=1)
        lap = laporan[(laporan.district_city == nama_laporan(kab)) & (laporan.event_date == besok)]
        kec = lap.sub_district.str.strip().str.title().value_counts()
        assert bool(len(lap)) == bool(r.banjir_besok), (kab, tgl)

        contoh.append({
            "judul": judul, "kabupaten_kota": kab, "tanggal": tgl, "besok": besok.strftime("%Y-%m-%d"),
            "status": status[0], "skor": round(float(prob[0]), 3),
            "banjir_besok": {"laporan": int(len(lap)), "kecamatan": kec.index.tolist()},
            "nilai": {f: (r[f].item() if hasattr(r[f], "item") else r[f]) for f in LANGKAH}
            | {"banjir_hari_ini": bool(r.banjir_hari_ini), "bulan": int(pd.Timestamp(tgl).month)},
        })
        print(f"{judul:38s} {kab} {tgl}: {status[0]} {prob[0]:.2f}, besoknya {len(lap)} laporan banjir")

    keluar = ROOT / "assets" / "simulasi.json"
    keluar.write_text(json.dumps({
        "sumber": "Data latih 2020-2023 dan data uji 2025 (notebook 02); laporan banjir DIBI BNPB dan BPBD Jawa Barat",
        "jarang": jarang, "suhu": suhu, "contoh": contoh,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{keluar.name}: {keluar.stat().st_size / 1e3:.1f} KB")


if __name__ == "__main__":
    main()
