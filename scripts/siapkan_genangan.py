"""
Data simulasi "naikkan air" untuk bagian "Kenapa Bandung mudah banjir?" di situs.

Model bak mandi: air dianggap naik rata dari titik terendah Sungai Citarum di Cekungan Bandung. Setiap titik grid
mendapat "muka genang", yaitu muka air terendah yang membuatnya terendam lewat jalur yang tersambung ke titik awal
(algoritma priority-flood). Celah keluar air di hilir Curug Jompong ditutup supaya air tidak mengalir ke Waduk Saguling.
Hasilnya ilustrasi bentuk cekungan, bukan prakiraan genangan: tanggul, drainase, dan aliran sungai tidak dihitung.

Masukan : ubin elevasi Terrarium zoom 11 (AWS Terrain Tiles, sekitar 76 m), memakai cache data/raw/_cache_peta/
          titik tempat dari OpenStreetMap (diambil 20 Des 2026, (c) kontributor OpenStreetMap, ODbL)
Keluaran: web/public/peta/genangan.bin  muka genang per titik grid maket, uint8: 650 + v * 0,5 m; 255 = tidak terendam
          web/src/data/genangan.json    kurva luas terendam, daftar tempat, dan muka air rujukan

Jalankan: python scripts/siapkan_genangan.py
"""
import heapq
import io
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

import siapkan_peta_web as peta

AKAR = Path(__file__).resolve().parent.parent
Z = 11
N = 2 ** Z * 256
BBOX = (107.40, -6.78, 107.95, -7.22)          # barat, utara, timur, selatan: seluruh dasar cekungan dan bibirnya
BENIH = (107.565, -6.99)                       # Citarum di sekitar Margaasih-Katapang, bagian terendah dasar cekungan
DINDING = ((107.515, -6.900), (107.515, -6.975))  # memotong lembah Citarum di hilir Curug Jompong
PUNCAK = 725.0      # paras tertinggi Danau Bandung Purba (T. Bachtiar, Geomagz 2011, dikutip detikJabar 20 Agu 2022)
LANGKAH = 1.0
KODE_AWAL, KODE_LANGKAH = 650.0, 0.5
CURUG_JOMPONG = (107.53215, -6.93956)

# Titik tempat dari OpenStreetMap: kecamatan (place=town/district), Alun-Alun Kota Bandung, dan Gedung Sate.
TEMPAT = [
    ("Baleendah", "Kab. Bandung", 107.62087, -6.99996),
    ("Dayeuhkolot", "Kab. Bandung", 107.62465, -6.98659),
    ("Bojongsoang", "Kab. Bandung", 107.63657, -6.98164),
    ("Gedebage", "Kota Bandung", 107.69802, -6.95674),
    ("Margahayu", "Kab. Bandung", 107.58480, -6.97175),
    ("Solokanjeruk", "Kab. Bandung", 107.74907, -7.01111),
    ("Rancaekek", "Kab. Bandung", 107.75926, -6.95873),
    ("Majalaya", "Kab. Bandung", 107.76153, -7.04933),
    ("Cileunyi", "Kab. Bandung", 107.74346, -6.94119),
    ("Alun-Alun Bandung", "Kota Bandung", 107.60705, -6.92184),
    ("Cicalengka", "Kab. Bandung", 107.83978, -6.98773),
    ("Gedung Sate", "Kota Bandung", 107.61878, -6.90265),
]
# Penanda yang ikut tampil di maket 3D (sisanya cukup di daftar).
PIN = ["Dayeuhkolot", "Rancaekek", "Majalaya", "Alun-Alun Bandung"]


def lon2x(lon):
    return (lon + 180) / 360 * N


def lat2y(lat):
    return (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * N


def muat_dem():
    tx0, tx1 = int(lon2x(BBOX[0]) // 256), int(lon2x(BBOX[2]) // 256)
    ty0, ty1 = int(lat2y(BBOX[1]) // 256), int(lat2y(BBOX[3]) // 256)
    mos = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256))
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            png = peta.unduh(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{tx}/{ty}.png",
                             f"terrarium_{Z}_{tx}_{ty}.png")
            a = np.asarray(Image.open(io.BytesIO(png)).convert("RGB")).astype(float)
            mos[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = \
                a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    x0, y0 = int(lon2x(BBOX[0]) - tx0 * 256), int(lat2y(BBOX[1]) - ty0 * 256)
    x1, y1 = int(lon2x(BBOX[2]) - tx0 * 256), int(lat2y(BBOX[3]) - ty0 * 256)
    dem = mos[y0:y1, x0:x1]
    gx0, gy0 = tx0 * 256 + x0, ty0 * 256 + y0  # piksel global pojok barat laut

    def ke_px(lon, lat):
        return lon2x(lon) - gx0, lat2y(lat) - gy0

    def ke_lonlat(px, py):
        lon = (px + gx0) / N * 360 - 180
        lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (py + gy0) / N))))
        return lon, lat

    return dem, ke_px, ke_lonlat


def tutup_celah(dem, ke_px):
    tinggi = dem.copy()
    (xa, ya), (xb, yb) = ke_px(*DINDING[0]), ke_px(*DINDING[1])
    for t in np.linspace(0, 1, int(max(abs(xb - xa), abs(yb - ya)) * 2) + 1):
        x, y = round(xa + (xb - xa) * t), round(ya + (yb - ya) * t)
        tinggi[max(y - 1, 0):y + 2, max(x - 1, 0):x + 2] = 1e9
    return tinggi


def priority_flood(tinggi, benih, batas):
    """Muka air terendah yang membuat tiap sel tersambung ke benih (lintasan minimaks)."""
    h, w = tinggi.shape
    muka = np.full(tinggi.shape, np.inf)
    by, bx = benih
    muka[by, bx] = tinggi[by, bx]
    antre = [(muka[by, bx], by, bx)]
    tetangga = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1))
    while antre:
        m, y, x = heapq.heappop(antre)
        if m > muka[y, x] or m > batas:
            continue
        for dy, dx in tetangga:
            yy, xx = y + dy, x + dx
            if 0 <= yy < h and 0 <= xx < w:
                nm = max(m, tinggi[yy, xx])
                if nm < muka[yy, xx]:
                    muka[yy, xx] = nm
                    heapq.heappush(antre, (nm, yy, xx))
    return muka


def main():
    dem, ke_px, ke_lonlat = muat_dem()
    tinggi = tutup_celah(dem, ke_px)
    bx, by = (round(v) for v in ke_px(*BENIH))
    jendela = tinggi[by - 3:by + 4, bx - 3:bx + 4]
    j, i = np.unravel_index(np.argmin(jendela), jendela.shape)
    by, bx = by - 3 + j, bx - 3 + i
    dasar = float(tinggi[by, bx])
    muka = priority_flood(tinggi, (by, bx), batas=PUNCAK + 15)

    # Air tidak boleh keluar dari kotak hitungan sebelum mencapai paras puncak.
    tepi = np.concatenate([muka[0], muka[-1], muka[:, 0], muka[:, -1]])
    luap = float(tepi.min())
    assert luap > PUNCAK, f"air keluar dari kotak hitungan di {luap} m"
    print(f"dem {dem.shape}, titik awal {dasar:.1f} m, air baru keluar kotak di {luap:.1f} m")

    # Luas terendam untuk tiap muka air.
    hh, ww = dem.shape
    _, lat_baris = ke_lonlat(np.zeros(hh), np.arange(hh) + 0.5)
    luas_sel = (156543.03392 * np.cos(np.radians(lat_baris)) / 2 ** Z / 1000) ** 2  # km2 per sel, per baris
    tingkat = np.round(np.arange(dasar, PUNCAK + 1e-9, LANGKAH), 2)
    luas = [round(float(((muka <= L) * luas_sel[:, None]).sum()), 1) for L in tingkat]

    # Muka genang per titik grid maket: median sel halus di sekitar titik itu.
    info = json.loads((AKAR / "web/public/peta/relief.json").read_text(encoding="utf-8"))
    mw, mh, mb = info["w"], info["h"], info["bbox"]
    jj, ii = np.mgrid[0:hh, 0:ww]
    lon, lat = ke_lonlat(ii + 0.5, jj + 0.5)
    gi = np.round((lon - mb[0]) / (mb[2] - mb[0]) * (mw - 1)).astype(int)
    gj = np.round((mb[1] - lat) / (mb[1] - mb[3]) * (mh - 1)).astype(int)
    label = gj * mw + gi
    nilai = np.where(np.isfinite(muka), muka, 9999.0)
    ada = np.unique(label)
    median = ndimage.median(nilai, labels=label, index=ada)
    kisi = np.full(mw * mh, 9999.0)
    kisi[ada] = median
    # Titik yang tidak pernah terendam tapi bersebelahan dengan genangan ikut nilai tetangga terendahnya, supaya
    # tepi genangan di 3D tidak menyisakan celah kering. Di layar, tepi tetap dipotong oleh tinggi medan.
    kisi = kisi.reshape(mh, mw)
    tetangga = ndimage.minimum_filter(kisi, size=3, mode="nearest")
    kisi = np.where(kisi > PUNCAK + 10, tetangga, kisi).ravel()
    kode = np.where(kisi > PUNCAK + 10, 255,
                    np.clip(np.round((kisi - KODE_AWAL) / KODE_LANGKAH), 0, 254)).astype(np.uint8)
    (AKAR / "web/public/peta/genangan.bin").write_bytes(kode.tobytes())

    tempat = []
    for nama, wilayah, tlon, tlat in TEMPAT:
        x, y = (round(v) for v in ke_px(tlon, tlat))
        m = float(np.median(muka[y - 1:y + 2, x - 1:x + 2]))
        tempat.append({"nama": nama, "wilayah": wilayah, "lon": tlon, "lat": tlat,
                       "muka": round(m, 1) if math.isfinite(m) and m <= PUNCAK else None,
                       "pin": nama in PIN})
        print(f"  {nama:18s} {'tidak terendam' if tempat[-1]['muka'] is None else tempat[-1]['muka']}")
    tempat.sort(key=lambda t: (t["muka"] is None, t["muka"] or 0, t["nama"]))

    hasil = {
        "dasar": dasar,
        "puncak": PUNCAK,
        "langkah": LANGKAH,
        "luas": luas,
        "kode": {"awal": KODE_AWAL, "langkah": KODE_LANGKAH},
        "tempat": tempat,
        "curugJompong": list(CURUG_JOMPONG),
    }
    (AKAR / "web/src/data/genangan.json").write_text(json.dumps(hasil, ensure_ascii=False, separators=(",", ":")),
                                                     encoding="utf-8")
    for L in (dasar + 2, dasar + 5, dasar + 7, dasar + 10, 680, 700, PUNCAK):
        k = int(round((L - dasar) / LANGKAH))
        print(f"  muka {L:6.1f} m: {luas[k]:6.1f} km2")
    print("titik maket terendam di puncak:", int((kode <= (PUNCAK - KODE_AWAL) / KODE_LANGKAH).sum()))


if __name__ == "__main__":
    main()
