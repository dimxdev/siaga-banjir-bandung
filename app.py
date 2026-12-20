"""Siaga Banjir Bandung Raya: peringatan dini risiko banjir esok hari per kab/kota di Jawa Barat.

Kelompok Dataforge, DATASCAPE Academy 2026.
Menjalankan secara lokal:  streamlit run app.py

Tampilannya mengikuti situs web (https://siaga-banjir-bandung.pages.dev): warna, kartu status dengan papan duga,
motif kontur, dan peta wilayah. Logika model ada di siaga_inti.py dan tidak bergantung pada tampilan.
"""
import json
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import quote

import altair as alt
import numpy as np
import pandas as pd
import pydeck as pdk
import streamlit as st

import siaga_inti as inti
from kartu_bagikan import buat_kartu, pecah_langkah
from siaga_inti import BANDUNG_RAYA, BULAN, KABKOTA, STATUS, WIB, hitung_fitur, prediksi, tanggal_id

ROOT = Path(__file__).resolve().parent
APP_URL = "https://siaga-banjir-bandung.streamlit.app"
WEB_URL = "https://siaga-banjir-bandung.pages.dev/"
KONTUR = "./app/static/kontur.svg"

# Warna tulisan per status (lebih gelap dari warna isi supaya kontrasnya cukup), sama dengan situs web.
TINTA = {"Aman": "#027A48", "Waspada": "#B54708", "Siaga": "#B42318"}

LOGO = ('<svg width="34" height="34" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" '
        'fill="#0A8F9C"/><path d="M12 38c5 0 5-4 10-4s5 4 10 4 5-4 10-4 5 4 10 4" fill="none" stroke="#fff" '
        'stroke-width="4.5" stroke-linecap="round"/><path d="M12 27c5 0 5-4 10-4s5 4 10 4 5-4 10-4 5 4 10 4" '
        'fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="4.5" stroke-linecap="round"/></svg>')

CSS = """
<style>
.block-container {padding-top: 1.4rem; padding-bottom: 0; max-width: 1240px;}
header[data-testid="stHeader"] {background: transparent;}
h1, h2, h3, h4 {letter-spacing: -0.02em;}
.angka {font-variant-numeric: tabular-nums;}

/* motif kontur: SVG hitam polos sebagai mask, warnanya mengikuti latar */
.motif {position:absolute; pointer-events:none; z-index:0;
        -webkit-mask-image: url(KONTUR), radial-gradient(ellipse 85% 95% at 100% 0%, #000 30%, transparent 78%);
        mask-image: url(KONTUR), radial-gradient(ellipse 85% 95% at 100% 0%, #000 30%, transparent 78%);
        -webkit-mask-size: 175% auto, 100% 100%; mask-size: 175% auto, 100% 100%;
        -webkit-mask-position: 62% 38%, 0 0; mask-position: 62% 38%, 0 0;
        -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat;
        -webkit-mask-composite: source-in; mask-composite: intersect;}

.topbar {position:relative; display:flex; justify-content:space-between; align-items:center; gap:16px;
         padding-bottom:16px; border-bottom:1px solid #DDE8EC; margin-bottom:26px; flex-wrap:wrap;}
.brand {display:flex; align-items:center; gap:10px; font-size:1.2rem; font-weight:800; color:#0B1F33;
        letter-spacing:-0.02em;}
.brand span {color:#0A8F9C;}
.stamp {font-size:0.82rem; color:#4A6272; text-align:right; line-height:1.5;}
.stamp b {color:#0B1F33;}

.kepala {position:relative; isolation:isolate; padding:6px 0 4px;}
.kepala .motif {right:0; top:-10px; width:100%; height:330px; background:#0A8F9C; opacity:.2;
    -webkit-mask-image: url(KONTUR), radial-gradient(ellipse 80% 100% at 100% 0%, #000 25%, transparent 75%),
      linear-gradient(to bottom, transparent, #000 18%);
    mask-image: url(KONTUR), radial-gradient(ellipse 80% 100% at 100% 0%, #000 25%, transparent 75%),
      linear-gradient(to bottom, transparent, #000 18%);
    -webkit-mask-size: 170% auto, 100% 100%, 100% 100%; mask-size: 170% auto, 100% 100%, 100% 100%;
    -webkit-mask-position: 70% 35%, 0 0, 0 0; mask-position: 70% 35%, 0 0, 0 0;}
.eyebrow {position:relative; font-size:0.9rem; font-weight:600; color:#07707A; margin-bottom:10px;}
.hero-title {position:relative; font-size:3rem; font-weight:800; line-height:1.04; color:#0B1F33;
             letter-spacing:-0.035em; margin:0 0 14px 0; max-width:620px;}
.hero-lead {position:relative; font-size:1.02rem; color:#24394A; max-width:560px; line-height:1.6; margin-bottom:20px;}

.situs3d {position:relative; display:flex; justify-content:space-between; align-items:center; gap:16px;
          margin:22px 0 8px; padding:16px 20px; border-radius:20px; background:#0B1F33; overflow:hidden;
          color:#FFFFFF !important; text-decoration:none !important; isolation:isolate;}
.situs3d .motif {inset:0; background:#5CC8D2; opacity:.25;
                 -webkit-mask-size:135% auto, 100% 100%; mask-size:135% auto, 100% 100%;}
.situs3d:hover {background:#24394A;}
.situs3d .motif {display:block;}
.situs3d span {position:relative; display:block;}
.situs3d b {position:relative; display:block; font-size:1rem; font-weight:700;}
.situs3d small {position:relative; display:block; font-size:0.85rem; color:rgba(255,255,255,0.72); margin-top:2px;}
.situs3d i {position:relative; font-style:normal; font-weight:700; font-size:0.85rem; white-space:nowrap;
            background:#FFFFFF; color:#0B1F33; padding:8px 14px; border-radius:999px;}

/* kartu status: sama dengan situs web */
.kartu {border-radius:28px; padding:26px 28px; border:1px solid; margin-top:10px;}
.kartu-atas {display:grid; grid-template-columns:minmax(0,1fr) auto; column-gap:12px;}
.kartu-label {font-size:0.82rem; font-weight:600;}
.kartu-status {font-size:3.6rem; font-weight:800; line-height:1; letter-spacing:-0.045em; margin-top:6px;}
.kartu-judul {font-size:1.06rem; font-weight:600; color:#0B1F33; margin-top:8px;}
.kartu-skor {font-size:0.8rem; color:#24394A; line-height:1.6; margin-top:10px;}
.kartu-skor b {color:#0B1F33;}
.kartu-duga {grid-column:2; grid-row:1 / span 2;}
.kartu-bawah {margin-top:16px; padding-top:16px; border-top:1px solid rgba(11,31,51,.1);}
.kartu-bawah h4 {font-size:0.86rem; font-weight:700; color:#0B1F33; margin:0 0 10px 0; padding:0;}
.kartu-bawah ol {list-style:none; padding:0; margin:0;}
.kartu-bawah li {display:flex; gap:10px; font-size:0.86rem; line-height:1.4; color:#24394A; margin:0 0 7px 0;}
.kartu-bawah li span {flex-shrink:0; display:flex; align-items:center; justify-content:center; width:18px; height:18px;
                      border-radius:50%; color:#FFFFFF; font-size:0.7rem; font-weight:700; margin-top:1px;}
.kartu-bawah p {font-size:0.94rem; color:#24394A; line-height:1.6; margin:0;}
.duga {display:flex; height:164px;}
.duga-angka {position:relative; width:44px;}
.duga-angka span {position:absolute; right:6px; transform:translateY(50%); background:#0B1F33; color:#FFFFFF;
                  font-size:0.75rem; font-weight:700; line-height:1; padding:3px 7px; border-radius:999px;}
.duga-papan {position:relative; width:40px; overflow:hidden; border-radius:7px; border:1px solid rgba(11,31,51,.15);
             background:#FFFFFF;}
.duga-papan svg {position:absolute; inset:0; width:100%; height:100%;}
.duga-air {position:absolute; left:0; right:0; bottom:0; background:rgba(29,127,184,.25); border-top:2px solid #1D7FB8;}
.duga-zona {position:absolute; right:0; width:4px;}
.duga-garis {position:absolute; left:0; right:0; border-top:1px dashed rgba(11,31,51,.45);}
.duga-teks {position:relative; width:58px;}
.duga-teks span {position:absolute; left:8px; transform:translateY(50%); font-size:0.72rem; line-height:1;}

.factor-grid {display:grid; grid-template-columns:1fr 1fr; gap:10px;}
.factor {background:#FFFFFF; border:1px solid #DDE8EC; border-radius:18px; padding:15px 17px;}
.factor-k {font-size:0.78rem; font-weight:500; color:#4A6272;}
.factor-v {font-size:1.45rem; font-weight:800; color:#0B1F33; letter-spacing:-0.02em; margin-top:2px;}
.factor-v small {font-size:0.8rem; font-weight:500; color:#4A6272; letter-spacing:0;}

.section-title {font-size:1.7rem; font-weight:800; color:#0B1F33; margin:52px 0 6px; letter-spacing:-0.03em;}
.section-lead {font-size:0.95rem; color:#4A6272; margin-bottom:18px; max-width:640px; line-height:1.55;}
.region {background:#FFFFFF; border:1px solid #DDE8EC; border-radius:18px; padding:16px; height:100%;}
.region.aktif {border-color:#0B1F33;}
.region-name {font-size:0.86rem; color:#24394A; font-weight:600;}
.region-baris {display:flex; justify-content:space-between; align-items:baseline; gap:8px; margin-top:8px;}
.region-status {font-size:1.2rem; font-weight:800; letter-spacing:-0.02em;}
.region-skor {font-size:0.82rem; color:#4A6272; font-weight:600;}
.dot {display:inline-block; width:10px; height:10px; border-radius:50%; margin-right:8px; vertical-align:middle;}
.rank-row {display:flex; justify-content:space-between; align-items:center; padding:9px 2px;
           border-bottom:1px solid #EAF1F3; font-size:0.9rem; color:#24394A;}
.rank-row:last-child {border-bottom:none;}
.rank-score {font-variant-numeric: tabular-nums; color:#4A6272; font-size:0.85rem; font-weight:600;}
.legenda {display:flex; flex-wrap:wrap; gap:6px 16px; font-size:0.78rem; color:#24394A; margin-top:10px;}
.legenda span {display:flex; align-items:center; gap:6px;}
.legenda i {display:inline-block; width:10px; height:10px; border-radius:3px;}
.sim-contoh {font-size:0.9rem; font-weight:700; color:#0B1F33; margin:4px 0 8px;}
.catatan {background:#FFFFFF; border:1px solid #DDE8EC; border-radius:24px; padding:22px 24px; margin-top:10px;}
.catatan h4 {font-size:0.92rem; font-weight:700; color:#0B1F33; margin:0 0 10px 0; padding:0;}
.catatan p {font-size:0.86rem; line-height:1.6; color:#24394A; margin:0 0 10px 0;}
.catatan p:last-child {margin-bottom:0;}
.catatan ul {margin:0 0 10px 0; padding-left:18px;}
.catatan li {font-size:0.86rem; line-height:1.5; color:#24394A; margin:0 0 4px 0;}
.share-title {font-size:0.9rem; font-weight:700; color:#0B1F33; margin:22px 0 8px;}
.note {font-size:0.8rem; color:#4A6272; line-height:1.55; margin-top:8px;}

.footer {position:relative; isolation:isolate; overflow:hidden; width:100vw; margin:64px 0 0 calc(50% - 50vw);
         padding:36px max(24px, calc(50vw - 600px)) 40px;
         background:#0B1F33; color:rgba(255,255,255,.7); font-size:0.82rem; line-height:1.65;}
.footer .motif {inset:0 0 0 auto; width:72%; background:#5CC8D2; opacity:.2;
                -webkit-mask-image: url(KONTUR), radial-gradient(ellipse 75% 130% at 100% 50%, #000 25%, transparent 80%);
                mask-image: url(KONTUR), radial-gradient(ellipse 75% 130% at 100% 50%, #000 25%, transparent 80%);
                -webkit-mask-size:135% auto, 100% 100%; mask-size:135% auto, 100% 100%;
                -webkit-mask-position:45% 55%, 0 0; mask-position:45% 55%, 0 0;}
.footer-isi {position:relative; max-width:1240px;}
.footer b {color:#FFFFFF;}
.footer .brand {color:#FFFFFF; margin-bottom:12px;}
.footer .brand span {color:#5CC8D2;}
.footer small {display:block; margin-top:14px; color:rgba(255,255,255,.5); font-size:0.76rem;}

/* tab seperti tombol segmen di situs web */
.stTabs [role="tablist"] {gap:4px; background:#FFFFFF; border:1px solid #DDE8EC; border-radius:16px; padding:4px;
    width:fit-content; max-width:100%; box-shadow:none;}
.stTabs [role="tablist"]::before, .stTabs [role="tablist"]::after {display:none;}
.stTabs [data-testid="stTab"] {height:38px; padding:0 16px; border-radius:12px; border:none; color:#24394A;
    display:flex; align-items:center; box-shadow:none;}
.stTabs [data-testid="stTab"]::before, .stTabs [data-testid="stTab"]::after,
.stTabs .react-aria-SelectionIndicator {display:none;}
.stTabs [data-testid="stTab"]:hover {background:#F5F9FA;}
.stTabs [data-testid="stTab"][aria-selected="true"] {background:#0B1F33;}
.stTabs [data-testid="stTab"] p {font-weight:600; font-size:0.92rem; color:inherit;}
.stTabs [data-testid="stTab"][aria-selected="true"] p {color:#FFFFFF;}
.stSelectbox [role="group"], .stMultiSelect [role="group"] {border-radius:16px; min-height:48px; background:#FFFFFF;}
div[data-testid="stForm"] {border-radius:24px; background:#FFFFFF;}
div[data-testid="stExpander"] details {border-radius:16px; background:#FFFFFF;}
.stDownloadButton button, .stLinkButton a {border-radius:14px; min-height:44px; font-weight:600;}

@media (max-width: 640px) {
  .hero-title {font-size:2.1rem;}
  .kartu {padding:22px 20px;}
  .kartu-status {font-size:3rem;}
  .kartu-atas > div:first-child {grid-column:1 / span 2;}
  .kartu-duga {grid-column:2; grid-row:2; margin-top:12px;}
  .factor-grid {grid-template-columns:1fr;}
  .situs3d {flex-direction:column; align-items:flex-start;}
  .stamp {text-align:left;}
  .stTabs [data-testid="stTab"] {padding:0 11px;}
  .stTabs [data-testid="stTab"] p {font-size:0.86rem;}
}
</style>
""".replace("KONTUR", KONTUR)


# ----------------------------------------------------------------------------- data & model
@st.cache_resource
def muat_model():
    return inti.muat_artefak()


@st.cache_data(ttl=3600, show_spinner="Mengambil data cuaca terbaru…")
def ambil_cuaca():
    return inti.ambil_cuaca()


@st.cache_data
def muat_batas():
    return json.loads((ROOT / "assets" / "jabar_kabkota.geojson").read_text(encoding="utf-8"))


@st.cache_data
def muat_simulasi():
    """Batas nilai yang jarang di data latih dan contoh kejadian nyata 2025 (scripts/siapkan_simulasi.py)."""
    return json.loads((ROOT / "assets" / "simulasi.json").read_text(encoding="utf-8"))


# Slider Simulasi: fitur -> (label, terendah, tertinggi, langkah, nilai awal, format, satuan, desimal).
# Batasnya mengikuti nilai terendah dan tertinggi di data latih 2020-2023 (dibulatkan), supaya model tidak diminta
# menilai kondisi yang belum pernah dilihatnya. Random Forest tidak bisa menebak di luar rentang itu.
SLIDER_SIM = {
    "banjir_7hari_terakhir": ("Jumlah hari banjir dalam 7 hari terakhir", 0, 7, 1, 0, None, "", 0),
    "temperature_2m_mean": ("Suhu rata-rata (°C)", 19.5, 31.5, 0.5, 24.0, "%.1f", "°C", 1),
    "relative_humidity_2m_mean": ("Kelembapan udara (%)", 41, 99, 1, 85, None, "%", 0),
    "precipitation_sum": ("Hujan hari ini (mm)", 0.0, 150.0, 0.5, 30.0, "%.1f", "mm", 1),
    "precipitation_hours": ("Lama hujan hari ini (jam)", 0, 24, 1, 8, None, "jam", 0),
    "hujan_kemarin": ("Hujan kemarin (mm)", 0.0, 150.0, 0.5, 15.0, "%.1f", "mm", 1),
    "hujan_3hari": ("Total hujan 3 hari terakhir (mm)", 0.0, 400.0, 1.0, 60.0, "%.0f", "mm", 0),
    "hujan_7hari": ("Total hujan 7 hari (mm)", 0.0, 450.0, 1.0, 110.0, "%.0f", "mm", 0),
    "hujan_14hari": ("Total hujan 14 hari (mm)", 0.0, 640.0, 1.0, 180.0, "%.0f", "mm", 0),
    "hari_hujan_beruntun": ("Hari hujan beruntun", 0, 120, 1, 4, None, "hari", 0),
    "soil_moisture_0_to_7cm_mean": ("Kelembapan tanah (m³/m³)", 0.10, 0.50, 0.005, 0.40, "%.3f", "m³/m³", 3),
    "perubahan_tanah_3hari": ("Perubahan kelembapan tanah, 3 hari", -0.13, 0.15, 0.005, 0.02, "%.3f", "m³/m³", 3),
}
KOLOM_SIM = [
    ["banjir_7hari_terakhir", "temperature_2m_mean", "relative_humidity_2m_mean"],
    ["precipitation_sum", "precipitation_hours", "hujan_kemarin", "hujan_3hari"],
    ["hujan_7hari", "hujan_14hari", "hari_hujan_beruntun", "soil_moisture_0_to_7cm_mean", "perubahan_tanah_3hari"],
]
NAMA_SIM = {"precipitation_sum": "Hujan hari ini", "hujan_kemarin": "Hujan kemarin", "hujan_3hari": "Hujan 3 hari",
            "hujan_7hari": "Hujan 7 hari", "hujan_14hari": "Hujan 14 hari", "hari_hujan_beruntun": "Hujan beruntun",
            "perubahan_tanah_3hari": "Kenaikan kelembapan tanah", "relative_humidity_2m_mean": "Kelembapan udara",
            "banjir_7hari_terakhir": "Hari banjir sepekan terakhir"}
AWAL_SIM = {f: v[4] for f, v in SLIDER_SIM.items()} | {
    "kabupaten_kota": "Kabupaten Bandung", "bulan": 12, "banjir_hari_ini": False}


# ----------------------------------------------------------------------------- komponen tampilan
def html(s):
    # Baris diratakan kiri supaya Markdown tidak membaca HTML berindentasi sebagai blok kode.
    st.markdown("\n".join(b.strip() for b in s.splitlines() if b.strip()), unsafe_allow_html=True)


def skor(x):
    return f"{x:.2f}".replace(".", ",")


def desimal(x, digit=1):
    return f"{x:.{digit}f}".replace(".", ",")


# Tanda "E" bergantian kiri-kanan seperti papan duga air di pos pantau sungai; satu tanda = 0,1 skor.
TANDA_E = "".join(
    f'<g fill="{"#24394A" if k % 2 == 0 else "#4A6272"}" fill-opacity=".55">'
    f'<rect x="{6 if k % 2 == 0 else 26}" y="{200 - (k + 1) * 20}" width="4" height="20"/>'
    + "".join(f'<rect x="{6 if k % 2 == 0 else 16}" y="{200 - (k + 1) * 20 + d}" width="14" height="2.6"/>'
              for d in (0, 8.7, 17.4))
    + "</g>" for k in range(10))


def papan_duga(prob, status, thr_w, thr_s):
    p = min(max(prob, 0.0), 1.0) * 100
    zona = [("Aman", 0, thr_w), ("Waspada", thr_w, thr_s), ("Siaga", thr_s, 1)]
    pita = "".join(f'<div class="duga-zona" style="bottom:{a * 100}%; height:{(b - a) * 100}%; '
                   f'background:{STATUS[s]["hex"]}"></div>' for s, a, b in zona)
    garis = "".join(f'<div class="duga-garis" style="bottom:{a * 100}%"></div>' for a in (thr_w, thr_s))
    teks = "".join(f'<span style="bottom:{(a + b) * 50}%; color:{TINTA[s]}; '
                   f'font-weight:{800 if s == status else 600}; opacity:{1 if s == status else .6}">{s}</span>'
                   for s, a, b in zona)
    return (f'<div class="duga" role="meter" aria-label="Skor risiko banjir" aria-valuenow="{prob:.2f}" '
            f'aria-valuemin="0" aria-valuemax="1">'
            f'<div class="duga-angka"><span class="angka" style="bottom:{p}%">{skor(prob)}</span></div>'
            f'<div class="duga-papan"><svg viewBox="0 0 40 200" preserveAspectRatio="none" aria-hidden="true">{TANDA_E}</svg>'
            f'<div class="duga-air" style="height:{p}%"></div>{pita}{garis}</div>'
            f'<div class="duga-teks" aria-hidden="true">{teks}</div></div>')


def panel_status(status, prob, label, thr_w, thr_s):
    s = STATUS[status]
    langkah = pecah_langkah(s["saran"])
    if langkah:
        isi = "".join(f'<li><span style="background:{TINTA[status]}">{i}</span>{t}</li>'
                      for i, t in enumerate(langkah, 1))
        bawah = f"<h4>Yang bisa disiapkan sekarang</h4><ol>{isi}</ol>"
    else:
        bawah = f"<p>{s['saran']}</p>"
    html(f"""
    <div class="kartu" style="background:{s['soft']}; border-color:{s['hex']}59">
      <div class="kartu-atas">
        <div>
          <div class="kartu-label" style="color:{TINTA[status]}">{label}</div>
          <div class="kartu-status" style="color:{TINTA[status]}">{status}</div>
        </div>
        <div>
          <div class="kartu-judul">{s['judul']}</div>
          <div class="kartu-skor">Skor model <b class="angka">{skor(prob)}</b> dari 1. Status Siaga mulai
            <span class="angka">{skor(thr_s)}</span>, Waspada mulai <span class="angka">{skor(thr_w)}</span>.</div>
        </div>
        <div class="kartu-duga">{papan_duga(prob, status, thr_w, thr_s)}</div>
      </div>
      <div class="kartu-bawah">{bawah}</div>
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


def peta_wilayah(hari, pilih):
    """Bidang tiap kab/kota diwarnai status dan ditinggikan sesuai skor, seperti maket di situs web."""
    gj = json.loads(json.dumps(muat_batas()))
    for f in gj["features"]:
        n = f["properties"]["nama"]
        x = hari.loc[n]
        aktif = n == pilih
        f["properties"].update(
            status=x.status, skor=skor(x.prob), hujan=f"{x.precipitation_sum:.1f}".replace(".", ","),
            warna=STATUS[x.status]["rgb"] + [255 if aktif else 235],
            tinggi=1200 + x.prob * 26000 + (5000 if aktif else 0))
    bidang = pdk.Layer("GeoJsonLayer", gj, extruded=True, wireframe=False, pickable=True, auto_highlight=True,
                       get_elevation="properties.tinggi", get_fill_color="properties.warna",
                       highlight_color=[11, 31, 51, 70], material={"ambient": 0.75, "diffuse": 0.35,
                                                                     "shininess": 4, "specularColor": [40, 40, 40]})
    # Garis batas di permukaan atas tiap bidang, supaya wilayah bertetangga dengan status sama tetap terpisah.
    tepi = [{"path": [[x, y, f["properties"]["tinggi"] + 60] for x, y in cincin[0]]}
            for f in gj["features"] for cincin in f["geometry"]["coordinates"]]
    garis = pdk.Layer("PathLayer", tepi, get_path="path", get_color=[255, 255, 255, 230], get_width=1.6,
                      width_units="'pixels'", joint_rounded=True)
    return pdk.Deck(
        layers=[bidang, garis], map_style=pdk.map_styles.CARTO_LIGHT,
        initial_view_state=pdk.ViewState(latitude=-7.05, longitude=107.55, zoom=7.35, pitch=48, bearing=-10,
                                         min_zoom=6.5, max_zoom=10),
        tooltip={"html": "<b>{nama}</b><br/>{status} besok · skor {skor}<br/>Hujan hari ini {hujan} mm",
                 "style": {"backgroundColor": "#0B1F33", "color": "white", "fontSize": "12px",
                           "fontFamily": "Plus Jakarta Sans, sans-serif", "borderRadius": "10px", "padding": "8px 10px"}})


# ----------------------------------------------------------------------------- halaman
st.set_page_config(page_title="Siaga Banjir Bandung Raya", page_icon=str(ROOT / "static" / "favicon.png"),
                   layout="wide", initial_sidebar_state="collapsed")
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
  <div class="brand">{LOGO}<div>Siaga<span>Banjir</span></div></div>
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
        hari = inti.fitur_hari_ini(fitur, hari_ini)

        kiri, kanan = st.columns([1.05, 1], gap="large")
        with kiri:
            html(f"""<div class="kepala"><div class="motif"></div>
              <div class="eyebrow">Prakiraan untuk {tanggal_id(besok)}</div>
              <div class="hero-title">Risiko banjir besok di Bandung Raya</div>
              <div class="hero-lead">Skor dihitung dari hujan 14 hari terakhir, kelembapan tanah, musim, dan riwayat
              banjir tiap kabupaten/kota di Jawa Barat sejak 2020.</div></div>""")
            pilih = st.selectbox("Pilih kabupaten/kota", list(KABKOTA), index=list(KABKOTA).index("Kabupaten Bandung"))
            with st.expander("Hari ini sudah ada banjir? Tandai wilayahnya"):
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
            panel_status(r.status, r.prob, f"Status besok untuk {pilih}", THR_W, THR_S)

            # --- bagikan
            st_ = STATUS[r.status]
            png = buat_kartu(
                wilayah=pilih, tanggal=tanggal_id(besok), status=r.status, prob=float(r.prob),
                faktor=[("Hujan hari ini", f"{r.precipitation_sum:.0f} mm"),
                        ("Hujan 3 hari", f"{r.hujan_3hari:.0f} mm"),
                        ("Hujan beruntun", f"{int(r.hari_hujan_beruntun)} hari")],
                saran=st_["saran"], warna=st_["hex"], warna_soft=st_["soft"],
                warna_skala=(STATUS["Aman"]["hex"], STATUS["Waspada"]["hex"], STATUS["Siaga"]["hex"]),
                thr_w=THR_W, thr_s=THR_S, url=APP_URL, tinta=TINTA[r.status])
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
            # Isi tautan hanya elemen inline; <div> di dalam <a> membuat Markdown menutup tautannya lebih awal.
            html(f'<a class="situs3d" href="{WEB_URL}" target="_blank" rel="noopener"><span class="motif"></span>'
                 '<span><b>Maket 3D interaktif</b><small>Relief asli Cekungan Bandung, hujan besok, dan batas '
                 'kecamatan</small></span><i>Buka situs</i></a>')
            html('<div style="height:8px"></div>')
            kotak_faktor([
                ("Hujan hari ini", f"{desimal(r.precipitation_sum)} <small>mm · {r.precipitation_hours:.0f} jam</small>"),
                ("Hujan 3 hari terakhir", f"{r.hujan_3hari:.0f} <small>mm</small>"),
                ("Hujan 14 hari terakhir", f"{r.hujan_14hari:.0f} <small>mm</small>"),
                ("Hari hujan beruntun", f"{int(r.hari_hujan_beruntun)} <small>hari</small>"),
                ("Kelembapan tanah", f"{desimal(r.soil_moisture_0_to_7cm_mean, 2)} <small>m³/m³</small>"),
                ("Riwayat banjir wilayah", f"{desimal(pre['rawan_historis'].get(pilih, 0) * 100)}% <small>hari, 2020–2023</small>"),
            ])
            html('<div style="height:18px"></div>')
            st.altair_chart(grafik_hujan(fitur[fitur.kabupaten_kota == pilih].set_index("tanggal"), hari_ini),
                            width="stretch")

        # --- Bandung Raya
        html('<div class="section-title">Bandung Raya besok</div>'
             '<div class="section-lead">Empat wilayah di cekungan Bandung yang dilalui Sungai Citarum dan anak-anak sungainya.</div>')
        cols = st.columns(4, gap="small")
        for col, n in zip(cols, BANDUNG_RAYA):
            x = hari.loc[n]
            s = STATUS[x.status]
            with col:
                html(f"""<div class="region{' aktif' if n == pilih else ''}">
                  <div class="region-name">{n}</div>
                  <div class="region-baris"><span class="region-status" style="color:{TINTA[x.status]}"><span class="dot"
                    style="background:{s['hex']}"></span>{x.status}</span><span class="region-skor angka">skor {skor(x.prob)}</span></div>
                </div>""")

        # --- Jawa Barat
        jml = hari.status.value_counts()
        html('<div class="section-title">Jawa Barat</div>'
             f'<div class="section-lead">{int(jml.get("Siaga", 0))} wilayah Siaga, '
             f'{int(jml.get("Waspada", 0))} Waspada, dan {int(jml.get("Aman", 0))} Aman untuk {tanggal_id(besok)}.</div>')
        peta_col, daftar_col = st.columns([1.6, 1], gap="large")
        with peta_col:
            st.pydeck_chart(peta_wilayah(hari, pilih), height=480)
            legenda = "".join(f'<span><i style="background:{STATUS[s]["hex"]}"></i>{s}</span>' for s in STATUS)
            html(f'<div class="legenda">{legenda}</div>'
                 '<div class="note">Setiap bidang adalah satu kabupaten/kota. Warnanya mengikuti status besok dan '
                 f'tingginya mengikuti skor; {pilih} ditinggikan. Seret untuk menggeser, klik kanan lalu seret untuk '
                 'memutar, dan arahkan kursor ke wilayah untuk detail.</div>')
        with daftar_col:
            html('<div style="font-weight:700; color:#0B1F33; margin-bottom:6px">10 wilayah dengan skor tertinggi</div>')
            baris = ""
            for n, x in hari.sort_values("prob", ascending=False).head(10).iterrows():
                c = STATUS[x.status]["hex"]
                baris += (f'<div class="rank-row"><span><span class="dot" style="background:{c}"></span>{n}</span>'
                          f'<span class="rank-score">{skor(x.prob)}</span></div>')
            html(baris)

# ============================================================== SIMULASI
def isi_simulasi(nilai, contoh=None):
    for k, v in nilai.items():
        st.session_state[f"sim_{k}"] = v
    st.session_state.sim_contoh = contoh
    st.session_state.sim_tampil = contoh is not None


def pakai_contoh(i):
    c = muat_simulasi()["contoh"][i]
    isi_simulasi(c["nilai"] | {"kabupaten_kota": c["kabupaten_kota"]}, i)


def nilai_simulasi():
    return {k: st.session_state[f"sim_{k}"] for k in AWAL_SIM}


def sama_dengan_contoh(i):
    c = muat_simulasi()["contoh"][i]
    v = nilai_simulasi()
    return v["kabupaten_kota"] == c["kabupaten_kota"] and all(v[k] == x for k, x in c["nilai"].items())


def catatan_simulasi(v, contoh):
    """Penjelasan di samping hasil: asal contoh nyata, dan kenapa nilai ekstrem tidak selalu menaikkan skor."""
    sim = muat_simulasi()
    bagian = []
    if contoh is not None:
        c = sim["contoh"][contoh]
        tgl = datetime.strptime(c["tanggal"], "%Y-%m-%d").date()
        besok = datetime.strptime(c["besok"], "%Y-%m-%d").date()
        kec = c["banjir_besok"]["kecamatan"]
        if kec:
            contoh_kec = ", ".join(kec[:2]) + f", dan {kec[2]}" if len(kec) > 2 else " dan ".join(kec)
            hasil = (f"Besoknya, {tanggal_id(besok)}, data laporan bencana BNPB dan BPBD mencatat banjir di {len(kec)} "
                     f"kecamatan, di antaranya {contoh_kec}.")
        else:
            hasil = f"Besoknya, {tanggal_id(besok)}, tidak ada laporan banjir di {c['kabupaten_kota']}."
        bagian.append(f"<p><b>Kejadian nyata.</b> Ini kondisi {c['kabupaten_kota']} pada {tanggal_id(tgl)}, diambil "
                      f"dari data 2025 yang tidak dipakai saat melatih model. {hasil}</p>")
    jarang = {"99,9%": [], "99%": []}
    for f, batas in sim["jarang"].items():
        x = v[f]
        if x <= batas["p99"]:
            continue
        satuan, digit = SLIDER_SIM[f][6], SLIDER_SIM[f][7]
        angka = desimal(x, digit).removesuffix(",0") if digit == 1 else desimal(x, digit)
        jarang["99,9%" if x > batas["p999"] else "99%"].append(
            f"{NAMA_SIM[f].lower()} {angka}{'' if satuan in ('%', '') else ' '}{satuan}")
    if any(jarang.values()):
        isi = "".join(f"<li><b>Lebih tinggi dari {k} data harian 2020–2023:</b> {', '.join(d)}.</li>"
                      for k, d in jarang.items() if d)
        bagian.append(f"<p>Beberapa nilai jarang ada di data latih.</p><ul>{isi}</ul>")
    suhu = sim["suhu"]
    panas = v["temperature_2m_mean"] >= suhu["batas"]
    if panas:
        bagian.append(f"<p>Di data latih, hari dengan suhu rata-rata {desimal(suhu['batas'], 0)} °C ke atas sebagian besar "
                      "ada di pantai utara seperti Indramayu dan Cirebon, paling sering Agustus sampai Oktober, dan "
                      f"umumnya nyaris tanpa hujan. Besoknya banjir hanya pada {desimal(suhu['peluang_panas'] * 100)}% "
                      f"hari, dibanding {desimal(suhu['peluang_sejuk'] * 100)}% pada hari yang lebih sejuk.</p>")
    if any(jarang.values()) or panas:
        bagian.append("<p>Model belajar dari laporan banjir 2020–2023. Kondisi seperti ini jarang terjadi dan jarang diikuti "
                      "laporan banjir keesokan harinya, jadi skor tidak selalu naik ketika slider digeser ke kanan. "
                      "Random Forest juga tidak menebak di luar pola yang pernah dilihatnya.</p>")
    if bagian:
        html(f'<div class="catatan"><h4>Cara membaca hasil ini</h4>{"".join(bagian)}</div>')


def slider_simulasi(f):
    label, lo, hi, langkah, _, fmt, _, _ = SLIDER_SIM[f]
    st.slider(label, lo, hi, step=langkah, format=fmt, key=f"sim_{f}")


with tab_sim:
    for k, v in AWAL_SIM.items():
        st.session_state.setdefault(f"sim_{k}", v)
    st.session_state.setdefault("sim_contoh", None)
    st.session_state.setdefault("sim_tampil", False)

    html('<div class="section-title" style="margin-top:18px">Coba sendiri: hujan seperti apa yang membuat status naik?</div>'
         '<div class="section-lead">Atur kondisi cuaca hari ini, lalu lihat status yang diberikan model yang sama untuk '
         'esok hari. Rentang tiap slider mengikuti nilai terendah dan tertinggi di data latih 2020–2023.</div>')
    html('<div class="sim-contoh">Mulai dari kejadian nyata 2025</div>')
    tombol = st.columns([1.25, 1, 1, 0.6], gap="small")
    for i, (kol, c) in enumerate(zip(tombol, muat_simulasi()["contoh"])):
        kol.button(c["judul"], key=f"sim_tombol_{i}", on_click=pakai_contoh, args=(i,), width="stretch")
    tombol[3].button("Atur ulang", on_click=isi_simulasi, args=(AWAL_SIM,), width="stretch")

    with st.form("simulasi", border=True):
        a, b, c = st.columns(3, gap="large")
        with a:
            st.selectbox("Kabupaten/kota", list(KABKOTA), key="sim_kabupaten_kota")
            st.selectbox("Bulan", list(range(1, 13)), format_func=lambda x: BULAN[x - 1], key="sim_bulan")
            st.checkbox("Hari ini sudah ada laporan banjir", key="sim_banjir_hari_ini")
            for f in KOLOM_SIM[0]:
                slider_simulasi(f)
        with b:
            for f in KOLOM_SIM[1]:
                slider_simulasi(f)
        with c:
            for f in KOLOM_SIM[2]:
                slider_simulasi(f)
        kirim = st.form_submit_button("Hitung risiko", type="primary")
    if kirim:
        st.session_state.sim_tampil = True
        if st.session_state.sim_contoh is not None and not sama_dengan_contoh(st.session_state.sim_contoh):
            st.session_state.sim_contoh = None
    if st.session_state.sim_tampil:
        v = nilai_simulasi()
        if (v["hujan_3hari"] + 1 < v["precipitation_sum"] + v["hujan_kemarin"] or v["hujan_7hari"] < v["hujan_3hari"]
                or v["hujan_14hari"] < v["hujan_7hari"]):
            st.warning("Total hujan periode panjang lebih kecil dari periode yang lebih pendek. Hasil tetap dihitung, "
                       "tapi kondisi seperti ini tidak mungkin terjadi.")
        bulan = v["bulan"]
        baris = pd.DataFrame([{f: v[f] for f in SLIDER_SIM} | {
            "kabupaten_kota": v["kabupaten_kota"], "log_hujan": np.log1p(v["precipitation_sum"]),
            "musim_hujan": int(bulan in [11, 12, 1, 2, 3]), "bulan_sin": np.sin(2 * np.pi * bulan / 12),
            "bulan_cos": np.cos(2 * np.pi * bulan / 12), "banjir_hari_ini": int(v["banjir_hari_ini"]),
            "banjir_7hari_terakhir": max(v["banjir_7hari_terakhir"], int(v["banjir_hari_ini"])),
        }])
        p, s = prediksi(baris, pre, mdl)
        kol, samping = st.columns([1.2, 1], gap="large")
        with kol:
            panel_status(s[0], p[0], f"Hasil simulasi untuk {v['kabupaten_kota']}", THR_W, THR_S)
        with samping:
            catatan_simulasi(v, st.session_state.sim_contoh)

# ============================================================== METODOLOGI
with tab_metode:
    k1, k2 = st.columns([1.15, 1], gap="large")
    with k1:
        st.markdown(f"""
#### Cara kerja
1. Mengambil cuaca harian 27 kabupaten/kota Jawa Barat dari Open-Meteo: hujan, lama hujan, suhu, kelembapan udara, dan kelembapan tanah.
2. Menghitung fitur yang sama dengan saat pelatihan: akumulasi hujan 3, 7, dan 14 hari, hari hujan beruntun, perubahan kelembapan tanah, musim, dan riwayat banjir wilayah.
3. Model Random Forest memberi skor risiko banjir esok hari. Skor di bawah {skor(THR_W)} berstatus **Aman**, {skor(THR_W)} sampai {skor(THR_S)} **Waspada**, dan {skor(THR_S)} ke atas **Siaga**.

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

html(f"""<div class="footer"><div class="motif"></div><div class="footer-isi">
<div class="brand">{LOGO}<div>Siaga<span>Banjir</span></div></div>
<b>Siaga Banjir Bandung Raya</b>, Capstone Project Kelompok Dataforge, DATASCAPE Academy 2026:
Dimas Brotowali H, Muhammad Fikrul Basya, Wafa Abdullah Nurbani Adam, Ahmad Hilman Alhafizh.<br>
Alat bantu kewaspadaan berbasis data, bukan peringatan resmi. Ikuti selalu informasi BMKG dan BPBD.
<small>Data banjir: DIBI BNPB dan BPBD Jawa Barat melalui Mendeley Data (CC BY 4.0). Cuaca: Open-Meteo (CC BY 4.0).
Batas wilayah: geoBoundaries (CC BY 3.0 IGO). Peta dasar: CARTO, © kontributor OpenStreetMap.</small>
</div></div>""")
