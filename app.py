"""Siaga Banjir Bandung Raya: peringatan dini risiko banjir esok hari per kab/kota di Jawa Barat.

Kelompok Dataforge, DATASCAPE Academy 2026.
Menjalankan secara lokal:  streamlit run app.py
"""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

import altair as alt
import joblib
import numpy as np
import pandas as pd
import pydeck as pdk
import requests
import streamlit as st

from kartu_bagikan import buat_kartu

ROOT = Path(__file__).parent
WIB = timezone(timedelta(hours=7))
APP_URL = "https://siaga-banjir-bandung.streamlit.app"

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

CSS = """
<style>
.block-container {padding-top: 2.2rem; padding-bottom: 3rem; max-width: 1240px;}
header[data-testid="stHeader"] {background: transparent;}
h1, h2, h3 {letter-spacing: -0.02em;}
.topbar {display:flex; justify-content:space-between; align-items:flex-end; gap:16px;
         padding-bottom:18px; border-bottom:1px solid #DDE8EC; margin-bottom:28px; flex-wrap:wrap;}
.brand {font-size:1.55rem; font-weight:800; color:#0B1F33; letter-spacing:-0.03em; line-height:1.1;}
.brand span {color:#0A8F9C;}
.brand-sub {font-size:0.9rem; color:#4A6272; margin-top:4px;}
.stamp {font-size:0.82rem; color:#4A6272; text-align:right; line-height:1.5;}
.stamp b {color:#0B1F33;}
.eyebrow {font-size:0.85rem; font-weight:600; color:#0A8F9C; margin-bottom:6px;}
.hero-title {font-size:2.5rem; font-weight:800; line-height:1.08; color:#0B1F33;
             letter-spacing:-0.035em; margin:0 0 6px 0;}
.hero-lead {font-size:1.02rem; color:#4A6272; max-width:560px; margin-bottom:14px;}
.status-panel {border-radius:20px; padding:26px 28px; margin-top:4px;}
.status-label {font-size:0.85rem; font-weight:600; opacity:0.9;}
.status-word {font-size:3.1rem; font-weight:800; letter-spacing:-0.04em; line-height:1; margin:6px 0 4px;}
.status-sub {font-size:1.05rem; font-weight:600; color:#0B1F33;}
.status-advice {font-size:0.95rem; color:#24394A; margin-top:14px; line-height:1.55;}
.scale {margin-top:20px;}
.scale-track {position:relative; height:10px; border-radius:6px; overflow:hidden; display:flex;}
.scale-marker {position:relative; height:0;}
.scale-marker div {position:absolute; top:-17px; width:4px; height:24px; background:#0B1F33;
                   border-radius:2px; transform:translateX(-2px);}
.scale-legend {display:flex; justify-content:space-between; font-size:0.75rem; color:#4A6272; margin-top:10px;}
.factor-grid {display:grid; grid-template-columns:1fr 1fr; gap:12px;}
.factor {background:#FFFFFF; border:1px solid #DDE8EC; border-radius:14px; padding:14px 16px;}
.factor-k {font-size:0.78rem; color:#4A6272;}
.factor-v {font-size:1.45rem; font-weight:700; color:#0B1F33; letter-spacing:-0.02em;}
.factor-v small {font-size:0.8rem; font-weight:500; color:#4A6272;}
.section-title {font-size:1.35rem; font-weight:800; color:#0B1F33; margin:40px 0 4px; letter-spacing:-0.02em;}
.section-lead {font-size:0.92rem; color:#4A6272; margin-bottom:16px;}
.region {background:#FFFFFF; border:1px solid #DDE8EC; border-radius:16px; padding:16px 18px; height:100%;}
.region-name {font-size:0.85rem; color:#4A6272; font-weight:500;}
.region-status {font-size:1.35rem; font-weight:800; margin-top:2px; letter-spacing:-0.02em;}
.region-meta {font-size:0.8rem; color:#4A6272; margin-top:6px;}
.dot {display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:7px; vertical-align:middle;}
.rank-row {display:flex; justify-content:space-between; align-items:center; padding:9px 2px;
           border-bottom:1px solid #EAF1F3; font-size:0.9rem;}
.rank-row:last-child {border-bottom:none;}
.rank-score {font-variant-numeric: tabular-nums; color:#4A6272; font-size:0.85rem;}
.share-title {font-size:0.9rem; font-weight:700; margin:20px 0 8px;}
.note {font-size:0.8rem; color:#4A6272; line-height:1.55; margin-top:6px;}
.footer {margin-top:48px; padding-top:18px; border-top:1px solid #DDE8EC; font-size:0.8rem;
         color:#4A6272; line-height:1.6;}
div[data-testid="stTabs"] button p {font-weight:600; font-size:0.95rem;}
@media (max-width: 640px) {
  .hero-title {font-size:1.9rem;}
  .status-word {font-size:2.4rem;}
}
</style>
"""


# ----------------------------------------------------------------------------- data & model
@st.cache_resource
def muat_model():
    pre = joblib.load(ROOT / "models" / "preprocessor.joblib")
    mdl = joblib.load(ROOT / "models" / "model_siaga_banjir_rf.joblib")
    return pre, mdl


@st.cache_data(ttl=3600, show_spinner="Mengambil data cuaca terbaru…")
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


# ----------------------------------------------------------------------------- komponen tampilan
def tanggal_id(d):
    return f"{HARI[d.weekday()]}, {d.day} {BULAN[d.month - 1]} {d.year}"


def html(s):
    st.markdown(s, unsafe_allow_html=True)


def panel_status(status, prob, label, thr_w, thr_s):
    s = STATUS[status]
    w1, w2 = thr_w * 100, (thr_s - thr_w) * 100
    pos = min(max(prob, 0.0), 1.0) * 100
    html(f"""
    <div class="status-panel" style="background:{s['soft']}; border:1px solid {s['hex']}40">
      <div class="status-label" style="color:{s['hex']}">{label}</div>
      <div class="status-word" style="color:{s['hex']}">{status}</div>
      <div class="status-sub">{s['judul']}</div>
      <div class="scale">
        <div class="scale-track">
          <div style="width:{w1}%; background:{STATUS['Aman']['hex']}"></div>
          <div style="width:{w2}%; background:{STATUS['Waspada']['hex']}"></div>
          <div style="flex:1; background:{STATUS['Siaga']['hex']}"></div>
        </div>
        <div class="scale-marker"><div style="left:{pos}%"></div></div>
        <div class="scale-legend"><span>Aman</span><span>Skor model {prob:.2f}</span><span>Siaga</span></div>
      </div>
      <div class="status-advice">{s['saran']}</div>
    </div>""")


def kotak_faktor(items):
    isi = "".join(f'<div class="factor"><div class="factor-k">{k}</div>'
                  f'<div class="factor-v">{v}</div></div>' for k, v in items)
    html(f'<div class="factor-grid">{isi}</div>')


def grafik_hujan(d, hari_ini):
    d = d.reset_index()[["tanggal", "precipitation_sum"]].copy()
    d["jenis"] = np.where(d.tanggal.dt.date > hari_ini, "Prakiraan",
                          np.where(d.tanggal.dt.date == hari_ini, "Hari ini", "Tercatat"))
    warna = alt.Scale(domain=["Tercatat", "Hari ini", "Prakiraan"], range=["#9FD3D8", "#0A8F9C", "#D5E6EA"])
    return (alt.Chart(d, title=alt.Title("Curah hujan harian di wilayah ini", anchor="start",
                                         fontSize=13, fontWeight=700, color="#0B1F33"))
            .mark_bar(cornerRadiusTopLeft=4, cornerRadiusTopRight=4, size=14)
            .encode(x=alt.X("tanggal:T", title=None, axis=alt.Axis(format="%d %b", labelColor="#4A6272",
                                                                   grid=False, domainColor="#DDE8EC",
                                                                   tickColor="#DDE8EC")),
                    y=alt.Y("precipitation_sum:Q", title="mm/hari",
                            axis=alt.Axis(labelColor="#4A6272", titleColor="#4A6272", gridColor="#EAF1F3",
                                          domain=False, ticks=False)),
                    color=alt.Color("jenis:N", scale=warna, legend=alt.Legend(orient="bottom", title=None,
                                                                             labelColor="#4A6272")),
                    tooltip=[alt.Tooltip("tanggal:T", title="Tanggal", format="%d %b %Y"),
                             alt.Tooltip("precipitation_sum:Q", title="Hujan (mm)", format=".1f"),
                             alt.Tooltip("jenis:N", title="Data")])
            .properties(height=230)
            .configure_view(strokeWidth=0)
            .configure(font="Plus Jakarta Sans"))


# ----------------------------------------------------------------------------- halaman
st.set_page_config(page_title="Siaga Banjir Bandung Raya", page_icon="💧", layout="wide",
                   initial_sidebar_state="collapsed")
html(CSS)
pre, mdl = muat_model()
THR_W, THR_S = mdl["thr_waspada"], mdl["thr_siaga"]

hari_ini = datetime.now(WIB).date()
besok = hari_ini + timedelta(days=1)

try:
    cuaca, waktu_ambil = ambil_cuaca()
    data_ok, pesan_error = True, ""
except Exception as e:  # noqa: BLE001
    data_ok, pesan_error, waktu_ambil = False, str(e), None

stamp = (f"Data cuaca diperbarui <b>{waktu_ambil:%H.%M} WIB</b><br>Sumber: Open-Meteo"
         if data_ok else "Data cuaca belum tersedia")
html(f"""
<div class="topbar">
  <div><div class="brand">Siaga<span>Banjir</span></div>
       <div class="brand-sub">Peringatan dini risiko banjir untuk Bandung Raya dan Jawa Barat</div></div>
  <div class="stamp">{stamp}</div>
</div>""")

tab_prakiraan, tab_sim, tab_metode = st.tabs(["Prakiraan besok", "Simulasi", "Metodologi"])

# ============================================================== PRAKIRAAN
with tab_prakiraan:
    if not data_ok:
        st.error(f"Data cuaca gagal diambil ({pesan_error}). Muat ulang halaman beberapa menit lagi, "
                 "atau pakai tab Simulasi untuk mencoba model dengan data sendiri.")
    else:
        fitur = hitung_fitur(cuaca)
        hari = fitur[fitur.tanggal.dt.date == hari_ini].copy()
        if hari.empty:
            hari = fitur.groupby("kabupaten_kota").tail(3).groupby("kabupaten_kota").head(1).copy()

        kiri, kanan = st.columns([1.05, 1], gap="large")
        with kiri:
            html(f'<div class="eyebrow">Prakiraan untuk {tanggal_id(besok)}</div>'
                 '<div class="hero-title">Seberapa besar risiko banjir di wilayahmu besok?</div>'
                 '<div class="hero-lead">Dihitung dari hujan 14 hari terakhir, kelembapan tanah, musim, '
                 'dan riwayat banjir tiap kabupaten/kota sejak 2020.</div>')
            pilih = st.selectbox("Pilih wilayah", list(KABKOTA), index=list(KABKOTA).index("Kabupaten Bandung"))
            with st.expander("Ada laporan banjir hari ini? Tandai wilayahnya"):
                laporan = st.multiselect(
                    "Wilayah yang hari ini sudah dilaporkan banjir (dari BPBD atau berita)", list(KABKOTA),
                    placeholder="Pilih kabupaten/kota",
                    help="Banjir luapan sungai sering berlanjut beberapa hari, sehingga laporan hari ini "
                         "menaikkan risiko esok hari.")
            hari["banjir_hari_ini"] = hari.kabupaten_kota.isin(laporan).astype(int)
            hari["banjir_7hari_terakhir"] = hari["banjir_hari_ini"]
            hari["prob"], hari["status"] = prediksi(hari, pre, mdl)
            hari = hari.set_index("kabupaten_kota")
            r = hari.loc[pilih]
            panel_status(r.status, r.prob, f"Status {pilih}", THR_W, THR_S)

            # --- bagikan
            st_ = STATUS[r.status]
            png = buat_kartu(
                wilayah=pilih, tanggal=tanggal_id(besok), status=r.status, prob=float(r.prob),
                faktor=[("Hujan hari ini", f"{r.precipitation_sum:.0f} mm"),
                        ("Hujan 3 hari", f"{r.hujan_3hari:.0f} mm"),
                        ("Hujan beruntun", f"{int(r.hari_hujan_beruntun)} hari")],
                saran=st_["saran"], warna=st_["hex"], warna_soft=st_["soft"],
                warna_skala=(STATUS["Aman"]["hex"], STATUS["Waspada"]["hex"], STATUS["Siaga"]["hex"]),
                thr_w=THR_W, thr_s=THR_S, url=APP_URL)
            pesan = (f"Prakiraan risiko banjir {pilih} untuk {tanggal_id(besok)}: *{r.status.upper()}* "
                     f"({st_['judul'].lower()}).\n{st_['saran']}\n\nCek wilayahmu: {APP_URL}")
            html('<div class="share-title">Bagikan ke keluarga dan tetangga</div>')
            b1, b2 = st.columns(2, gap="small")
            with b1:
                st.download_button("Unduh kartu status", png, file_name=f"siaga-banjir-{pilih.lower().replace(' ', '-')}.png",
                                   mime="image/png", width="stretch")
            with b2:
                st.link_button("Kirim lewat WhatsApp", f"https://wa.me/?text={quote(pesan)}", width="stretch")
            with st.expander("Lihat kartu yang akan dibagikan"):
                st.image(png, width=360)
        with kanan:
            html('<div style="height:6px"></div>')
            kotak_faktor([
                ("Hujan hari ini", f"{r.precipitation_sum:.1f} <small>mm · {r.precipitation_hours:.0f} jam</small>"),
                ("Hujan 3 hari terakhir", f"{r.hujan_3hari:.0f} <small>mm</small>"),
                ("Hujan 14 hari terakhir", f"{r.hujan_14hari:.0f} <small>mm</small>"),
                ("Hari hujan beruntun", f"{int(r.hari_hujan_beruntun)} <small>hari</small>"),
                ("Kelembapan tanah", f"{r.soil_moisture_0_to_7cm_mean:.2f} <small>m³/m³</small>"),
                ("Riwayat banjir wilayah", f"{pre['rawan_historis'].get(pilih, 0):.1%} <small>hari, 2020–2023</small>"),
            ])
            html('<div style="height:18px"></div>')
            st.altair_chart(grafik_hujan(fitur[fitur.kabupaten_kota == pilih].set_index("tanggal"), hari_ini),
                            width="stretch")

        # --- Bandung Raya
        html('<div class="section-title">Bandung Raya</div>'
             '<div class="section-lead">Empat wilayah di cekungan Bandung yang dilalui Sungai Citarum dan anak-anak sungainya.</div>')
        cols = st.columns(4, gap="small")
        for col, n in zip(cols, BANDUNG_RAYA):
            x = hari.loc[n]
            s = STATUS[x.status]
            with col:
                html(f"""<div class="region">
                  <div class="region-name">{n}</div>
                  <div class="region-status" style="color:{s['hex']}"><span class="dot" style="background:{s['hex']}"></span>{x.status}</div>
                  <div class="region-meta">Skor {x.prob:.2f} · hujan hari ini {x.precipitation_sum:.1f} mm</div>
                </div>""")

        # --- Jawa Barat
        jml = hari.status.value_counts()
        html('<div class="section-title">Jawa Barat</div>'
             f'<div class="section-lead">{int(jml.get("Siaga", 0))} wilayah Siaga, '
             f'{int(jml.get("Waspada", 0))} Waspada, dan {int(jml.get("Aman", 0))} Aman untuk {tanggal_id(besok)}.</div>')
        peta_col, daftar_col = st.columns([1.6, 1], gap="large")
        with peta_col:
            m = hari.reset_index()
            m["lat"] = m.kabupaten_kota.map(lambda n: KABKOTA[n][0])
            m["lon"] = m.kabupaten_kota.map(lambda n: KABKOTA[n][1])
            m["warna"] = m.status.map(lambda s: STATUS[s]["rgb"] + [230])
            m["tinggi"] = m.prob * 85000
            m["skor"] = m.prob.map("{:.2f}".format)
            m["hujan"] = m.precipitation_sum.map("{:.1f}".format)
            tiang = pdk.Layer("ColumnLayer", data=m, get_position="[lon, lat]", get_elevation="tinggi",
                              elevation_scale=1, radius=3000, disk_resolution=24, extruded=True,
                              get_fill_color="warna", pickable=True, auto_highlight=True,
                              highlight_color=[11, 31, 51, 90])
            alas = pdk.Layer("ScatterplotLayer", data=m, get_position="[lon, lat]", get_radius=4500,
                             get_fill_color=[11, 31, 51, 18], stroked=False)
            st.pydeck_chart(pdk.Deck(
                layers=[alas, tiang], map_style=pdk.map_styles.CARTO_LIGHT,
                initial_view_state=pdk.ViewState(latitude=-7.25, longitude=107.62, zoom=7.25, pitch=50, bearing=-12,
                                                 min_zoom=6.5, max_zoom=9),
                tooltip={"html": "<b>{kabupaten_kota}</b><br/>{status} · skor {skor}<br/>Hujan hari ini {hujan} mm"
                                 "<br/><span style='opacity:.7'>Satu tiang mewakili seluruh wilayah ini</span>",
                         "style": {"backgroundColor": "#0B1F33", "color": "white", "fontSize": "12px",
                                   "fontFamily": "Plus Jakarta Sans, sans-serif", "borderRadius": "8px"}}),
                height=460)
            html('<div class="note">Setiap tiang mewakili <b>satu kabupaten/kota secara keseluruhan</b>, bukan area di bawah lingkarannya. '
                 'Tinggi tiang mengikuti skor risiko dan warnanya mengikuti status. Seret untuk menggeser, klik kanan lalu seret '
                 'untuk memutar, dan arahkan kursor ke tiang untuk detail.</div>')
        with daftar_col:
            html('<div style="font-weight:700; margin-bottom:6px">10 wilayah dengan skor tertinggi</div>')
            baris = ""
            for n, x in hari.sort_values("prob", ascending=False).head(10).iterrows():
                c = STATUS[x.status]["hex"]
                baris += (f'<div class="rank-row"><span><span class="dot" style="background:{c}"></span>{n}</span>'
                          f'<span class="rank-score">{x.prob:.2f}</span></div>')
            html(baris)

# ============================================================== SIMULASI
with tab_sim:
    html('<div class="section-title" style="margin-top:12px">Coba skenario cuaca sendiri</div>'
         '<div class="section-lead">Atur kondisi cuaca hari ini, lalu lihat status yang diberikan model untuk esok hari.</div>')
    with st.form("simulasi", border=True):
        a, b, c = st.columns(3, gap="large")
        with a:
            s_kab = st.selectbox("Kabupaten/kota", list(KABKOTA), index=3)
            s_bulan = st.selectbox("Bulan", list(range(1, 13)), index=11, format_func=lambda x: BULAN[x - 1])
            s_banjir = st.checkbox("Hari ini sudah ada laporan banjir")
            s_banjir7 = st.slider("Jumlah hari banjir dalam 7 hari terakhir", 0, 7, 0)
            s_suhu = st.slider("Suhu rata-rata (°C)", 15.0, 32.0, 24.0, 0.5)
            s_rh = st.slider("Kelembapan udara (%)", 40, 100, 85)
        with b:
            s_hujan = st.slider("Hujan hari ini (mm)", 0.0, 150.0, 30.0, 0.5)
            s_jam = st.slider("Lama hujan hari ini (jam)", 0, 24, 8)
            s_kemarin = st.slider("Hujan kemarin (mm)", 0.0, 150.0, 15.0, 0.5)
            s_3 = st.slider("Total hujan 3 hari terakhir (mm)", 0.0, 400.0, 60.0, 1.0)
        with c:
            s_7 = st.slider("Total hujan 7 hari (mm)", 0.0, 600.0, 110.0, 1.0)
            s_14 = st.slider("Total hujan 14 hari (mm)", 0.0, 900.0, 180.0, 1.0)
            s_beruntun = st.slider("Hari hujan beruntun", 0, 30, 4)
            s_tanah = st.slider("Kelembapan tanah (m³/m³)", 0.10, 0.50, 0.40, 0.005)
            s_dtanah = st.slider("Perubahan kelembapan tanah, 3 hari", -0.15, 0.15, 0.02, 0.005)
        kirim = st.form_submit_button("Hitung risiko", type="primary")
    if kirim:
        if s_3 < s_hujan or s_7 < s_3 or s_14 < s_7:
            st.warning("Total hujan periode panjang lebih kecil dari periode pendek. Hasil tetap dihitung, "
                       "tapi skenario ini tidak mungkin terjadi.")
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
        kol, _ = st.columns([1.2, 1])
        with kol:
            panel_status(s[0], p[0], f"Hasil simulasi untuk {s_kab}", THR_W, THR_S)

# ============================================================== METODOLOGI
with tab_metode:
    k1, k2 = st.columns([1.15, 1], gap="large")
    with k1:
        st.markdown(f"""
#### Cara kerja
1. Mengambil cuaca harian 27 kabupaten/kota Jawa Barat dari Open-Meteo: hujan, lama hujan, suhu, kelembapan udara, dan kelembapan tanah.
2. Menghitung fitur yang sama dengan saat pelatihan: akumulasi hujan 3, 7, dan 14 hari, hari hujan beruntun, perubahan kelembapan tanah, musim, dan riwayat banjir wilayah.
3. Model Random Forest memberi skor risiko banjir esok hari. Skor di bawah {THR_W:.2f} berstatus **Aman**, {THR_W:.2f} sampai {THR_S:.2f} **Waspada**, dan {THR_S:.2f} ke atas **Siaga**.

#### Data
- **Kejadian banjir:** 4.224 laporan banjir Jawa Barat 2020–2025 dari DIBI BNPB dan BPBD Jawa Barat (Saputra dkk., Mendeley Data, CC BY 4.0).
- **Cuaca historis:** Open-Meteo ERA5 2020–2025 untuk 27 kabupaten/kota, 59.184 hari-wilayah.
- Model dilatih pada 2020–2023, ambang status dipilih pada 2024, lalu diuji pada 2025 yang tidak pernah dilihat model.

#### Keterbatasan
- Ini alat bantu kewaspadaan, **bukan peringatan resmi**. Selalu ikuti informasi BMKG dan BPBD.
- Model hanya membaca cuaca. Tinggi muka air sungai, drainase, dan sampah tidak ada di data, jadi peringatan palsu masih cukup sering.
- Pelatihan memakai data reanalisis ERA5, sedangkan aplikasi memakai prakiraan Open-Meteo, sehingga nilainya bisa sedikit berbeda.
- Satu titik koordinat mewakili satu kabupaten/kota, sehingga hujan lokal di satu kecamatan bisa tidak tertangkap.
""")
    with k2:
        st.markdown("#### Hasil uji pada data 2025")
        st.dataframe(pd.DataFrame({
            "Model": ["Logistic Regression", "Gradient Boosting", "Random Forest", "Random Forest + banjir terkini"],
            "Recall": [0.13, 0.22, 0.27, 0.23], "F1": [0.12, 0.16, 0.16, 0.17],
            "PR-AUC": [0.079, 0.084, 0.086, 0.100]}), hide_index=True, width="stretch")
        st.caption("Model yang dipakai aplikasi: Random Forest + banjir terkini. Pada data ini, tebakan acak "
                   "hanya mendapat PR-AUC 0,030.")
        kotak_faktor([
            ("Peluang banjir saat status Siaga", "13,8% <small>vs rata-rata 3,0%</small>"),
            ("Hari banjir yang tertangkap Waspada + Siaga", "64% <small>dari 26% hari</small>"),
            ("Kab. Bandung 2025, banjir yang didahului Waspada/Siaga", "20 <small>dari 23 hari</small>"),
            ("Bobot keputusan dari fitur buatan tim", "64%"),
        ])

html("""<div class="footer">
<b>Siaga Banjir Bandung Raya</b>, Capstone Project Kelompok Dataforge, DATASCAPE Academy 2026:
Dimas Brotowali H, Muhammad Fikrul Basya, Wafa Abdullah Nurbani Adam, Ahmad Hilman Alhafizh.<br>
Data: DIBI BNPB & BPBD Jawa Barat via Mendeley Data (CC BY 4.0), Open-Meteo (CC BY 4.0).
Alat bantu kewaspadaan, bukan peringatan resmi. Ikuti selalu informasi BMKG dan BPBD.
</div>""")
