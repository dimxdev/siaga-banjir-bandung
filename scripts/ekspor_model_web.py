"""Mengekspor model Random Forest ke format biner ringkas supaya bisa dijalankan langsung di browser.

Hasil:
  web/public/model/rf.bin(.gz)  400 pohon dalam urutan preorder
  web/public/model/meta.json    urutan fitur, parameter scaler, kategori, riwayat kerawanan
  web/test/paritas.json         500 skenario acak + skor scikit-learn, untuk tes paritas

Format rf.bin (little endian):
  "RF01", uint32 jumlah_pohon, uint32 jumlah_node, uint32 jumlah_node_cabang, uint32 jumlah_fitur
  uint8[jumlah_node]           indeks fitur tiap node, 255 = daun
  (padding sampai kelipatan 4)
  float32[jumlah_node_cabang]  ambang tiap node cabang
  float32[jumlah_node]         peluang kelas "banjir" di tiap node

Anak kiri selalu node berikutnya dalam urutan preorder, sehingga indeks anak kanan
tidak perlu disimpan: browser menyusunnya ulang saat memuat model.

Ambang disimpan sebagai float32 yang dibulatkan ke bawah. scikit-learn membandingkan fitur
float32 dengan ambang float64, dan untuk setiap x float32 berlaku
x <= ambang64  <=>  x <= bulat_bawah_float32(ambang64), jadi keputusannya identik.

    python scripts/ekspor_model_web.py
"""
import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import siaga_inti as inti  # noqa: E402

KELOMPOK = {
    "precipitation_sum": "Hujan hari ini", "log_hujan": "Hujan hari ini",
    "precipitation_hours": "Lama hujan hari ini", "temperature_2m_mean": "Suhu rata-rata",
    "relative_humidity_2m_mean": "Kelembapan udara", "soil_moisture_0_to_7cm_mean": "Kelembapan tanah",
    "hujan_3hari": "Hujan 3 hari", "hujan_7hari": "Hujan 7 hari", "hujan_14hari": "Hujan 14 hari",
    "hari_hujan_beruntun": "Hari hujan beruntun", "hujan_kemarin": "Hujan kemarin",
    "perubahan_tanah_3hari": "Perubahan kelembapan tanah", "rawan_historis": "Riwayat banjir wilayah",
    "musim_hujan": "Musim dan bulan", "bulan_sin": "Musim dan bulan", "bulan_cos": "Musim dan bulan",
    "banjir_hari_ini": "Laporan banjir terkini", "banjir_7hari_terakhir": "Laporan banjir terkini",
}


def ambang_float32(t):
    t32 = np.float32(t)
    if float(t32) > t:
        t32 = np.nextafter(t32, np.float32(-np.inf))
    return t32


def ekspor_pohon(rf):
    fitur, ambang, nilai = [], [], []
    for est in rf.estimators_:
        t = est.tree_
        v = t.value[:, 0, :]
        p1 = v[:, 1] / v.sum(axis=1)
        tumpukan = [0]
        while tumpukan:
            n = tumpukan.pop()
            nilai.append(p1[n])
            if t.children_left[n] == -1:
                fitur.append(255)
            else:
                fitur.append(int(t.feature[n]))
                ambang.append(ambang_float32(float(t.threshold[n])))
                tumpukan.append(t.children_right[n])
                tumpukan.append(t.children_left[n])
    return (np.asarray(fitur, dtype=np.uint8), np.asarray(ambang, dtype=np.float32),
            np.asarray(nilai, dtype=np.float32))


def skenario_acak(n, rng):
    nama = list(inti.KABKOTA)
    baris = []
    for i in range(n):
        hujan = 0.0 if rng.random() < 0.2 else float(np.round(rng.gamma(1.2, 14), 1))
        h3 = hujan + float(np.round(rng.gamma(1.3, 18), 1))
        h7 = h3 + float(np.round(rng.gamma(1.4, 22), 1))
        h14 = h7 + float(np.round(rng.gamma(1.5, 25), 1))
        bulan = int(rng.integers(1, 13))
        banjir = int(rng.random() < 0.25)
        baris.append({
            "kabupaten_kota": nama[i % len(nama)], "bulan": bulan,
            "precipitation_sum": hujan, "precipitation_hours": float(rng.integers(0, 25)),
            "temperature_2m_mean": float(np.round(rng.uniform(16, 31), 1)),
            "relative_humidity_2m_mean": float(np.round(rng.uniform(45, 99), 1)),
            "soil_moisture_0_to_7cm_mean": float(np.round(rng.uniform(0.12, 0.48), 3)),
            "hujan_3hari": h3, "hujan_7hari": h7, "hujan_14hari": h14,
            "hari_hujan_beruntun": float(rng.integers(0, 20)),
            "hujan_kemarin": float(np.round(rng.gamma(1.2, 12), 1)),
            "perubahan_tanah_3hari": float(np.round(rng.uniform(-0.12, 0.12), 3)),
            "banjir_hari_ini": banjir, "banjir_7hari_terakhir": max(banjir, int(rng.integers(0, 3))),
        })
    return baris


def ke_dataframe(baris):
    df = pd.DataFrame(baris)
    df["log_hujan"] = np.log1p(df["precipitation_sum"])
    df["musim_hujan"] = df["bulan"].isin([11, 12, 1, 2, 3]).astype(int)
    df["bulan_sin"] = np.sin(2 * np.pi * df["bulan"] / 12)
    df["bulan_cos"] = np.cos(2 * np.pi * df["bulan"] / 12)
    return df


def main():
    pre, mdl = inti.muat_artefak()
    rf = mdl["model"]
    out = ROOT / "web" / "public" / "model"
    out.mkdir(parents=True, exist_ok=True)

    fitur, ambang, nilai = ekspor_pohon(rf)
    kepala = b"RF01" + struct.pack("<IIII", len(rf.estimators_), len(fitur), len(ambang), rf.n_features_in_)
    isi = kepala + fitur.tobytes()
    isi += b"\0" * (-len(isi) % 4)
    isi += ambang.astype("<f4").tobytes() + nilai.astype("<f4").tobytes()
    (out / "rf.bin").write_bytes(isi)
    (out / "rf.bin.gz").write_bytes(gzip.compress(isi, compresslevel=9, mtime=0))

    bulan = np.arange(1, 13)
    penting = {}
    for f, v in zip(mdl["fitur"], rf.feature_importances_):
        label = "Wilayah" if f.startswith("kabupaten_kota_") else KELOMPOK[f]
        penting[label] = penting.get(label, 0.0) + float(v)
    meta = {
        "fitur": mdl["fitur"],
        "numerik": pre["fitur_numerik"],
        "mean": pre["scaler"].mean_.tolist(),
        "scale": pre["scaler"].scale_.tolist(),
        "kategori": [str(c) for c in pre["encoder"].categories_[0]],
        "rawan": {k: float(v) for k, v in pre["rawan_historis"].items()},
        "rawanMean": float(pre["rawan_historis"].mean()),
        "bulanSin": np.sin(2 * np.pi * bulan / 12).tolist(),
        "bulanCos": np.cos(2 * np.pi * bulan / 12).tolist(),
        "ambang": {"waspada": float(mdl["thr_waspada"]), "siaga": float(mdl["thr_siaga"])},
        "jumlahPohon": len(rf.estimators_),
        "kelompok": KELOMPOK,
        "pentingnya": sorted(({"label": k, "nilai": v} for k, v in penting.items()),
                             key=lambda d: -d["nilai"]),
    }
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")

    rng = np.random.default_rng(2026)
    baris = skenario_acak(500, rng)
    prob, status = inti.prediksi(ke_dataframe(baris), pre, mdl)
    uji = ROOT / "web" / "test"
    uji.mkdir(parents=True, exist_ok=True)
    (uji / "paritas.json").write_text(json.dumps(
        [b | {"prob": float(p), "status": str(s)} for b, p, s in zip(baris, prob, status)],
        ensure_ascii=False), encoding="utf-8")

    print(f"rf.bin {len(isi) / 1e6:.2f} MB (gzip {len(gzip.compress(isi, 9)) / 1e6:.2f} MB), "
          f"{len(rf.estimators_)} pohon, {len(fitur)} node; paritas: {len(baris)} skenario, "
          f"status {dict(zip(*np.unique(status, return_counts=True)))}")


if __name__ == "__main__":
    main()
