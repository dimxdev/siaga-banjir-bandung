"""Siaga Banjir Bandung Raya: web app peringatan dini banjir per kab/kota di Jawa Barat.

Kelompok Dataforge, DATASCAPE Academy 2026.
Menjalankan secara lokal:  streamlit run app.py
"""
from datetime import datetime, timedelta, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pydeck as pdk
import requests
import streamlit as st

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

STATUS = {
    "Aman": {"emoji": "🟢", "warna": [49, 163, 84], "hex": "#31a354",
             "saran": "Risiko banjir rendah. Tetap pantau informasi cuaca."},
    "Waspada": {"emoji": "🟡", "warna": [253, 174, 107], "hex": "#e6900f",
                "saran": "Risiko meningkat. Bersihkan saluran air, siapkan dokumen penting "
                         "dalam wadah kedap air, pantau info BPBD."},
    "Siaga": {"emoji": "🔴", "warna": [214, 39, 40], "hex": "#d62728",
              "saran": "Risiko tinggi. Pindahkan barang berharga ke tempat tinggi, siapkan tas siaga, "
                       "kenali jalur evakuasi, dan ikuti arahan BPBD setempat."},
}


@st.cache_resource
def muat_model():
    pre = joblib.load(ROOT / "models" / "preprocessor.joblib")
    mdl = joblib.load(ROOT / "models" / "model_siaga_banjir_rf.joblib")
    return pre, mdl


@st.cache_data(ttl=3600, show_spinner="Mengambil data cuaca terbaru dari Open-Meteo…")
def ambil_cuaca():
    """Cuaca harian 15 hari terakhir + hari ini + 2 hari ke depan untuk 27 kab/kota (satu request)."""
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


def kartu_status(judul, status, prob, catatan=""):
    s = STATUS[status]
    st.markdown(
        f"""<div style="border-left:8px solid {s['hex']};padding:14px 18px;border-radius:8px;
        background:rgba(127,127,127,0.08);margin-bottom:8px">
        <div style="font-size:0.95rem;opacity:0.8">{judul}</div>
        <div style="font-size:2rem;font-weight:700;color:{s['hex']}">{s['emoji']} {status.upper()}</div>
        <div style="font-size:0.9rem">Skor risiko model: <b>{prob:.2f}</b>{catatan}</div>
        <div style="font-size:0.9rem;margin-top:6px">{s['saran']}</div></div>""",
        unsafe_allow_html=True,
    )


# ----------------------------------------------------------------------------- UI
st.set_page_config(page_title="Siaga Banjir Bandung Raya", page_icon="🌧️", layout="wide")
pre, mdl = muat_model()

st.title("🌧️ Siaga Banjir Bandung Raya")
st.caption("Peringatan dini risiko banjir **besok** untuk 27 kabupaten/kota di Jawa Barat, "
           "dengan fokus Bandung Raya. Dibuat oleh Kelompok Dataforge, DATASCAPE Academy 2026.")

tab_peta, tab_detail, tab_sim, tab_info = st.tabs(
    ["🗺️ Peta Risiko Besok", "📍 Detail Wilayah", "🧪 Simulasi Manual", "ℹ️ Tentang Model"])

# --- data live
data_ok = True
try:
    cuaca, waktu_ambil = ambil_cuaca()
except Exception as e:  # noqa: BLE001
    data_ok = False
    pesan_error = str(e)

hari_ini = datetime.now(WIB).date()
besok = hari_ini + timedelta(days=1)

with st.sidebar:
    st.header("⚙️ Pengaturan")
    st.write(f"Hari ini: **{hari_ini:%d %b %Y}**")
    st.write(f"Prediksi untuk: **{besok:%d %b %Y}**")
    laporan = st.multiselect(
        "Wilayah yang **hari ini** sudah dilaporkan banjir (opsional)",
        list(KABKOTA), help="Banjir luapan sungai sering berlanjut beberapa hari. Isi dari info BPBD/berita hari ini.")
    if st.button("🔄 Ambil ulang data cuaca"):
        ambil_cuaca.clear()
        st.rerun()
    st.divider()
    st.caption("Data cuaca: Open-Meteo (model prakiraan). Data banjir latih: BNPB/BPBD Jabar 2020–2025.")

if data_ok:
    fitur = hitung_fitur(cuaca)
    hari = fitur[fitur.tanggal.dt.date == hari_ini].copy()
    if hari.empty:  # jaga-jaga jika zona waktu API berbeda
        hari = fitur.groupby("kabupaten_kota").tail(3).groupby("kabupaten_kota").head(1).copy()
    hari["banjir_hari_ini"] = hari.kabupaten_kota.isin(laporan).astype(int)
    hari["banjir_7hari_terakhir"] = hari["banjir_hari_ini"]
    hari["prob"], hari["status"] = prediksi(hari, pre, mdl)
    hari["lat"] = hari.kabupaten_kota.map(lambda n: KABKOTA[n][0])
    hari["lon"] = hari.kabupaten_kota.map(lambda n: KABKOTA[n][1])

# ============================================================== TAB 1: PETA
with tab_peta:
    if not data_ok:
        st.error(f"Gagal mengambil data cuaca ({pesan_error}). Coba lagi nanti, atau pakai tab Simulasi Manual.")
    else:
        hitung = hari.status.value_counts()
        c1, c2, c3, c4 = st.columns(4)
        c1.metric("🔴 Siaga", int(hitung.get("Siaga", 0)))
        c2.metric("🟡 Waspada", int(hitung.get("Waspada", 0)))
        c3.metric("🟢 Aman", int(hitung.get("Aman", 0)))
        c4.metric("Data diperbarui", waktu_ambil.strftime("%H:%M WIB"))

        st.subheader("Bandung Raya")
        cols = st.columns(4)
        for col, n in zip(cols, BANDUNG_RAYA):
            r = hari[hari.kabupaten_kota == n].iloc[0]
            with col:
                kartu_status(n, r.status, r.prob, f"<br>Hujan hari ini: <b>{r.precipitation_sum:.1f} mm</b>")

        st.subheader("Peta risiko banjir besok, Jawa Barat")
        hari["warna"] = hari.status.map(lambda s: STATUS[s]["warna"] + [200])
        hari["radius"] = 5000 + hari.prob * 15000
        hari["prob_txt"] = hari.prob.map("{:.2f}".format)
        hari["hujan_txt"] = hari.precipitation_sum.map("{:.1f}".format)
        hari["hujan3_txt"] = hari.hujan_3hari.map("{:.1f}".format)
        layer = pdk.Layer("ScatterplotLayer", data=hari, get_position="[lon, lat]", get_fill_color="warna",
                          get_radius="radius", pickable=True, stroked=True, get_line_color=[40, 40, 40],
                          line_width_min_pixels=1, radius_min_pixels=7)
        st.pydeck_chart(pdk.Deck(
            layers=[layer], map_style=None,
            initial_view_state=pdk.ViewState(latitude=-6.9, longitude=107.6, zoom=7.2),
            tooltip={"html": "<b>{kabupaten_kota}</b><br>Status: {status}<br>Skor: {prob_txt}"
                             "<br>Hujan hari ini: {hujan_txt} mm<br>Hujan 3 hari: {hujan3_txt} mm"}))
        st.caption("Ukuran lingkaran = skor risiko. Arahkan kursor ke lingkaran untuk melihat detail.")

        tabel = (hari.sort_values("prob", ascending=False)
                 [["kabupaten_kota", "status", "prob", "precipitation_sum", "hujan_3hari", "hujan_7hari",
                   "soil_moisture_0_to_7cm_mean"]]
                 .rename(columns={"kabupaten_kota": "Kab/Kota", "status": "Status", "prob": "Skor risiko",
                                  "precipitation_sum": "Hujan hari ini (mm)", "hujan_3hari": "Hujan 3 hari (mm)",
                                  "hujan_7hari": "Hujan 7 hari (mm)",
                                  "soil_moisture_0_to_7cm_mean": "Kelembapan tanah (m³/m³)"}))
        st.dataframe(tabel.style.format({"Skor risiko": "{:.2f}", "Hujan hari ini (mm)": "{:.1f}",
                                         "Hujan 3 hari (mm)": "{:.1f}", "Hujan 7 hari (mm)": "{:.1f}",
                                         "Kelembapan tanah (m³/m³)": "{:.3f}"}),
                     hide_index=True, width="stretch")

# ============================================================== TAB 2: DETAIL
with tab_detail:
    if not data_ok:
        st.error("Data cuaca belum tersedia.")
    else:
        pilih = st.selectbox("Pilih kabupaten/kota", list(KABKOTA), index=list(KABKOTA).index("Kabupaten Bandung"))
        r = hari[hari.kabupaten_kota == pilih].iloc[0]
        kiri, kanan = st.columns([1, 2])
        with kiri:
            kartu_status(f"Risiko banjir {pilih}, {besok:%d %b %Y}", r.status, r.prob)
            st.markdown("**Faktor utama hari ini**")
            st.write(f"- Hujan hari ini: **{r.precipitation_sum:.1f} mm** ({r.precipitation_hours:.0f} jam)")
            st.write(f"- Hujan 3 hari terakhir: **{r.hujan_3hari:.1f} mm**")
            st.write(f"- Hujan 14 hari terakhir: **{r.hujan_14hari:.1f} mm**")
            st.write(f"- Hari hujan beruntun: **{int(r.hari_hujan_beruntun)} hari**")
            st.write(f"- Kelembapan tanah: **{r.soil_moisture_0_to_7cm_mean:.3f} m³/m³**")
            st.write(f"- Musim hujan: **{'ya' if r.musim_hujan else 'tidak'}**")
            st.write(f"- Kerawanan historis wilayah: **{pre['rawan_historis'].get(pilih, 0):.1%}** hari banjir (2020–2023)")
        with kanan:
            d = fitur[fitur.kabupaten_kota == pilih].set_index("tanggal")
            grafik = pd.DataFrame({"Hujan harian (mm)": d.precipitation_sum})
            st.markdown("**Curah hujan 15 hari terakhir + prakiraan**")
            st.bar_chart(grafik, color="#3182bd", height=280)
            st.caption("Batang setelah hari ini adalah prakiraan Open-Meteo.")

            # risiko ke depan: pakai prakiraan hari esok untuk menghitung risiko lusa
            depan = fitur[(fitur.kabupaten_kota == pilih) & (fitur.tanggal.dt.date >= hari_ini)].copy()
            depan["banjir_hari_ini"] = 0
            depan["banjir_7hari_terakhir"] = 0
            depan.loc[depan.tanggal.dt.date == hari_ini, ["banjir_hari_ini", "banjir_7hari_terakhir"]] = int(pilih in laporan)
            depan["prob"], depan["status"] = prediksi(depan, pre, mdl)
            depan["Untuk tanggal"] = (depan.tanggal + pd.Timedelta(days=1)).dt.strftime("%d %b %Y")
            depan["Status"] = depan.status.map(lambda s: f"{STATUS[s]['emoji']} {s}")
            st.markdown("**Perkiraan risiko beberapa hari ke depan** (makin jauh, makin tidak pasti)")
            st.dataframe(depan[["Untuk tanggal", "Status", "prob"]].rename(columns={"prob": "Skor risiko"})
                         .style.format({"Skor risiko": "{:.2f}"}), hide_index=True, width="stretch")

# ============================================================== TAB 3: SIMULASI
with tab_sim:
    st.markdown("Masukkan kondisi cuaca sendiri untuk melihat bagaimana model menilai risiko banjir esok hari.")
    with st.form("simulasi"):
        a, b, c = st.columns(3)
        with a:
            s_kab = st.selectbox("Kabupaten/kota", list(KABKOTA), index=3)
            s_bulan = st.selectbox("Bulan", list(range(1, 13)), index=11,
                                   format_func=lambda m: ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu",
                                                          "Sep", "Okt", "Nov", "Des"][m - 1])
            s_banjir = st.checkbox("Hari ini sudah ada laporan banjir")
            s_banjir7 = st.slider("Jumlah hari banjir 7 hari terakhir", 0, 7, int(s_banjir))
        with b:
            s_hujan = st.slider("Hujan hari ini (mm)", 0.0, 150.0, 30.0, 0.5)
            s_jam = st.slider("Lama hujan hari ini (jam)", 0, 24, 8)
            s_kemarin = st.slider("Hujan kemarin (mm)", 0.0, 150.0, 15.0, 0.5)
            s_3 = st.slider("Total hujan 3 hari terakhir (mm), termasuk hari ini", 0.0, 400.0, 60.0, 1.0)
        with c:
            s_7 = st.slider("Total hujan 7 hari (mm)", 0.0, 600.0, 110.0, 1.0)
            s_14 = st.slider("Total hujan 14 hari (mm)", 0.0, 900.0, 180.0, 1.0)
            s_beruntun = st.slider("Hari hujan beruntun", 0, 30, 4)
            s_tanah = st.slider("Kelembapan tanah (m³/m³)", 0.10, 0.50, 0.40, 0.005)
            s_dtanah = st.slider("Perubahan kelembapan tanah 3 hari", -0.15, 0.15, 0.02, 0.005)
            s_suhu = st.slider("Suhu rata-rata (°C)", 15.0, 32.0, 24.0, 0.5)
            s_rh = st.slider("Kelembapan udara (%)", 40, 100, 85)
        kirim = st.form_submit_button("🔮 Prediksi risiko banjir besok", type="primary")
    if kirim:
        if s_3 < s_hujan + s_kemarin or s_7 < s_3 or s_14 < s_7:
            st.warning("Catatan: total hujan 3/7/14 hari sebaiknya tidak lebih kecil dari periode yang lebih pendek.")
        baris = pd.DataFrame([{
            "kabupaten_kota": s_kab, "precipitation_sum": s_hujan, "precipitation_hours": s_jam,
            "temperature_2m_mean": s_suhu, "relative_humidity_2m_mean": s_rh,
            "soil_moisture_0_to_7cm_mean": s_tanah, "hujan_3hari": s_3, "hujan_7hari": s_7,
            "hujan_14hari": s_14, "hari_hujan_beruntun": s_beruntun, "hujan_kemarin": s_kemarin,
            "perubahan_tanah_3hari": s_dtanah, "log_hujan": np.log1p(s_hujan),
            "musim_hujan": int(s_bulan in [11, 12, 1, 2, 3]), "bulan_sin": np.sin(2 * np.pi * s_bulan / 12),
            "bulan_cos": np.cos(2 * np.pi * s_bulan / 12), "banjir_hari_ini": int(s_banjir),
            "banjir_7hari_terakhir": max(s_banjir7, int(s_banjir)),
        }])
        p, s = prediksi(baris, pre, mdl)
        kartu_status(f"Hasil prediksi untuk {s_kab}", s[0], p[0])
        st.caption(f"Ambang status: Waspada ≥ {mdl['thr_waspada']:.2f}, Siaga ≥ {mdl['thr_siaga']:.2f}.")

# ============================================================== TAB 4: TENTANG
with tab_info:
    st.markdown(f"""
### Cara kerja
1. Mengambil cuaca harian 27 kab/kota Jawa Barat dari **Open-Meteo**: hujan, lama hujan, suhu, kelembapan udara, dan kelembapan tanah.
2. Menghitung fitur yang sama dengan saat pelatihan: akumulasi hujan 3/7/14 hari, hari hujan beruntun, perubahan kelembapan tanah, musim, dan kerawanan historis wilayah.
3. Model **Random Forest** menghitung skor risiko banjir **esok hari**, lalu skor diubah menjadi status:
   - 🟢 **Aman**: skor < {mdl['thr_waspada']:.2f}
   - 🟡 **Waspada**: {mdl['thr_waspada']:.2f} ≤ skor < {mdl['thr_siaga']:.2f}
   - 🔴 **Siaga**: skor ≥ {mdl['thr_siaga']:.2f}

### Data & pelatihan
- **Kejadian banjir:** 4.224 laporan banjir Jawa Barat 2020–2025 dari DIBI BNPB & BPBD Jabar (dataset Mendeley, Saputra dkk., CC BY 4.0).
- **Cuaca historis:** Open-Meteo ERA5, 2020–2025, 27 kab/kota (59.184 hari-wilayah).
- Dilatih pada 2020–2023, ambang dipilih pada 2024, dan diuji pada **2025** (data yang tidak pernah dilihat model).

### Hasil uji (tahun 2025)
| Model | Recall | F1 | PR-AUC |
|---|---|---|---|
| Logistic Regression | 0,13 | 0,12 | 0,079 |
| Gradient Boosting | 0,22 | 0,16 | 0,084 |
| Random Forest | 0,27 | 0,16 | 0,086 |
| **Random Forest + info banjir terkini (dipakai)** | 0,23 | **0,17** | **0,100** |

- Hari berstatus **Siaga** benar-benar banjir 13,8% kali, sekitar **4,6×** rata-rata (3,0%).
- Status Waspada + Siaga menangkap **64%** hari banjir, padahal hanya mencakup 26% hari.
- Di **Kabupaten Bandung**, 20 dari 23 hari banjir pada 2025 sudah berstatus Waspada/Siaga sehari sebelumnya.

### Keterbatasan
- Ini **alat bantu kewaspadaan**, bukan peringatan resmi. Ikuti selalu informasi **BMKG** dan **BPBD**.
- Model hanya melihat cuaca. Tinggi muka air sungai, drainase, dan sampah tidak masuk data, sehingga peringatan palsu masih cukup sering.
- Model dilatih dengan data reanalisis ERA5, sedangkan aplikasi memakai data prakiraan Open-Meteo. Nilainya bisa sedikit berbeda.
- Satu titik koordinat mewakili satu kab/kota, jadi hujan lokal di satu kecamatan bisa tidak tertangkap.

### Tim Dataforge
Dimas Brotowali H (ketua) · Muhammad Fikrul Basya · Wafa Abdullah Nurbani Adam · Ahmad Hilman Alhafizh
""")
