"""Inti pipeline Siaga Banjir: data cuaca, fitur, dan prediksi.

Dipakai bersama oleh aplikasi Streamlit (app.py) dan pipeline batch situs web
(scripts/prediksi_batch.py), sehingga keduanya selalu menghitung fitur yang sama
dengan notebook Day 2 dan memakai model yang sama.
"""
from datetime import datetime, timedelta, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import requests

ROOT = Path(__file__).parent
WIB = timezone(timedelta(hours=7))

KABKOTA = {
    "Kabupaten Bogor": (-6.48, 106.83), "Kabupaten Sukabumi": (-7.00, 106.70),
    "Kabupaten Cianjur": (-6.82, 107.14), "Kabupaten Bandung": (-7.00, 107.61),
    "Kabupaten Garut": (-7.21, 107.90), "Kabupaten Tasikmalaya": (-7.36, 108.11),
    "Kabupaten Ciamis": (-7.33, 108.35), "Kabupaten Kuningan": (-6.98, 108.48),
    "Kabupaten Cirebon": (-6.76, 108.48), "Kabupaten Majalengka": (-6.84, 108.23),
    "Kabupaten Sumedang": (-6.86, 107.92), "Kabupaten Indramayu": (-6.33, 108.32),
    "Kabupaten Subang": (-6.57, 107.76), "Kabupaten Purwakarta": (-6.56, 107.44),
    "Kabupaten Karawang": (-6.31, 107.30), "Kabupaten Bekasi": (-6.25, 107.15),
    "Kabupaten Bandung Barat": (-6.84, 107.49), "Kabupaten Pangandaran": (-7.70, 108.49),
    "Kota Bogor": (-6.60, 106.80), "Kota Sukabumi": (-6.92, 106.93),
    "Kota Bandung": (-6.91, 107.61), "Kota Cirebon": (-6.71, 108.56),
    "Kota Bekasi": (-6.24, 106.99), "Kota Depok": (-6.40, 106.82),
    "Kota Cimahi": (-6.87, 107.54), "Kota Tasikmalaya": (-7.33, 108.22),
    "Kota Banjar": (-7.37, 108.54),
}
BANDUNG_RAYA = ["Kabupaten Bandung", "Kota Bandung", "Kabupaten Bandung Barat", "Kota Cimahi"]
VAR_CUACA = ["precipitation_sum", "precipitation_hours", "temperature_2m_mean",
             "relative_humidity_2m_mean", "soil_moisture_0_to_7cm_mean"]
BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus",
         "September", "Oktober", "November", "Desember"]
HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]

STATUS = {
    "Aman": {"hex": "#12B76A", "soft": "#E7F8EF", "rgb": [18, 183, 106],
             "judul": "Risiko rendah",
             "saran": "Tidak ada tanda bahaya dari pola cuaca. Tetap pantau informasi BMKG."},
    "Waspada": {"hex": "#F79009", "soft": "#FFF4E5", "rgb": [247, 144, 9],
                "judul": "Risiko meningkat",
                "saran": "Bersihkan saluran air di sekitar rumah, simpan dokumen penting dalam wadah "
                         "kedap air, dan pantau kanal informasi BPBD."},
    "Siaga": {"hex": "#F04438", "soft": "#FEECEB", "rgb": [240, 68, 56],
              "judul": "Risiko tinggi",
              "saran": "Pindahkan barang berharga ke tempat yang lebih tinggi, siapkan tas siaga, "
                       "kenali jalur evakuasi, dan ikuti arahan BPBD setempat."},
}


def muat_artefak(root=ROOT):
    """Preprocessor (encoder, scaler, riwayat kerawanan) dan model Random Forest beserta ambang status."""
    pre = joblib.load(Path(root) / "models" / "preprocessor.joblib")
    mdl = joblib.load(Path(root) / "models" / "model_siaga_banjir_rf.joblib")
    return pre, mdl


def ambil_cuaca():
    """Cuaca harian 15 hari terakhir, hari ini, dan 2 hari ke depan untuk 27 kab/kota (satu request)."""
    nama = list(KABKOTA)
    r = requests.get(
        "https://api.open-meteo.com/v1/forecast",
        params={
            "latitude": ",".join(str(KABKOTA[n][0]) for n in nama),
            "longitude": ",".join(str(KABKOTA[n][1]) for n in nama),
            "daily": ",".join(VAR_CUACA),
            "past_days": 15, "forecast_days": 3, "timezone": "Asia/Jakarta",
        },
        timeout=30,
    )
    r.raise_for_status()
    hasil = r.json()
    if isinstance(hasil, dict):
        hasil = [hasil]
    bagian = []
    for n, j in zip(nama, hasil):
        d = pd.DataFrame(j["daily"]).rename(columns={"time": "tanggal"})
        d.insert(0, "kabupaten_kota", n)
        bagian.append(d)
    df = pd.concat(bagian, ignore_index=True)
    df["tanggal"] = pd.to_datetime(df["tanggal"])
    df[VAR_CUACA] = df.groupby("kabupaten_kota")[VAR_CUACA].transform(lambda s: s.ffill().bfill())
    return df, datetime.now(WIB)


def hitung_fitur(df):
    """Feature engineering yang sama persis dengan notebook Day 2."""
    df = df.sort_values(["kabupaten_kota", "tanggal"]).copy()
    g = df.groupby("kabupaten_kota", group_keys=False)
    df["hujan_3hari"] = g["precipitation_sum"].transform(lambda s: s.rolling(3, min_periods=1).sum())
    df["hujan_7hari"] = g["precipitation_sum"].transform(lambda s: s.rolling(7, min_periods=1).sum())
    df["hujan_14hari"] = g["precipitation_sum"].transform(lambda s: s.rolling(14, min_periods=1).sum())
    df["hujan_kemarin"] = g["precipitation_sum"].shift(1).fillna(0)

    def beruntun(s):
        hujan = (s >= 1).astype(int)
        blok = (hujan != hujan.shift()).cumsum()
        return hujan.groupby(blok).cumsum()

    df["hari_hujan_beruntun"] = g["precipitation_sum"].transform(beruntun)
    df["perubahan_tanah_3hari"] = g["soil_moisture_0_to_7cm_mean"].diff(3).fillna(0)
    bulan = df["tanggal"].dt.month
    df["musim_hujan"] = bulan.isin([11, 12, 1, 2, 3]).astype(int)
    df["bulan_sin"] = np.sin(2 * np.pi * bulan / 12)
    df["bulan_cos"] = np.cos(2 * np.pi * bulan / 12)
    df["log_hujan"] = np.log1p(df["precipitation_sum"])
    return df


def fitur_hari_ini(fitur, hari_ini):
    """Satu baris fitur per kab/kota untuk hari ini, dasar prediksi banjir esok hari."""
    hari = fitur[fitur.tanggal.dt.date == hari_ini].copy()
    if hari.empty:
        hari = fitur.groupby("kabupaten_kota").tail(3).groupby("kabupaten_kota").head(1).copy()
    return hari


def prediksi(baris, pre, mdl):
    """baris: DataFrame berisi fitur mentah + banjir_hari_ini + banjir_7hari_terakhir."""
    b = baris.copy()
    b["rawan_historis"] = b["kabupaten_kota"].map(pre["rawan_historis"]).fillna(pre["rawan_historis"].mean())
    num = pd.DataFrame(pre["scaler"].transform(b[pre["fitur_numerik"]]),
                       columns=pre["fitur_numerik"], index=b.index)
    kat = pd.DataFrame(pre["encoder"].transform(b[pre["fitur_kategori"]]),
                       columns=pre["encoder"].get_feature_names_out(pre["fitur_kategori"]), index=b.index)
    X = pd.concat([num, b[pre["fitur_siap"]], kat, b[["banjir_hari_ini", "banjir_7hari_terakhir"]]], axis=1)
    prob = mdl["model"].predict_proba(X[mdl["fitur"]])[:, 1]
    status = np.where(prob >= mdl["thr_siaga"], "Siaga",
                      np.where(prob >= mdl["thr_waspada"], "Waspada", "Aman"))
    return prob, status


def tanggal_id(d):
    return f"{HARI[d.weekday()]}, {d.day} {BULAN[d.month - 1]} {d.year}"
