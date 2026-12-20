"""Menyiapkan data peta untuk situs web. Cukup dijalankan sekali; hasilnya ikut di-commit.

Sumber data:
- Elevasi: AWS Terrain Tiles format Terrarium (Mapzen; SRTM NASA dan sumber lain).
- Batas kab/kota dan garis pantai: geoBoundaries IDN ADM2 (BPS, WFP, OCHA ROAP; CC BY 3.0 IGO).
- Sungai dan waduk: OpenStreetMap lewat Overpass API (© kontributor OpenStreetMap, ODbL).

Hasil:
  web/public/peta/relief.bin    elevasi maket Cekungan Bandung, uint16 (meter), W x H titik, baris dari utara ke selatan
  web/public/peta/wilayah.bin   indeks wilayah uint8 per titik maket: k = wilayah ke-k di daftar "wilayah", 255 = waduk
  web/public/peta/jabar.bin     relief seluruh Jawa Barat yang lebih kasar: elevasi uint16 lalu indeks uint8
                                (0 = daratan di luar Jawa Barat, 254 = laut, 255 = waduk); juga versi .gz
  web/public/peta/relief.json   ukuran grid, nama wilayah, batas, sungai, titik label, kotak tiap wilayah
  web/src/data/jabar.json       path SVG 27 kab/kota untuk peta ringkas Jawa Barat
  web/src/data/penampang.json   penampang utara-selatan Tangkuban Parahu sampai Gunung Malabar

    python scripts/siapkan_peta_web.py
"""
import gzip
import io
import json
import math
import time
from pathlib import Path

import numpy as np
import requests
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "raw" / "_cache_peta"
PETA = ROOT / "web" / "public" / "peta"
DATA_WEB = ROOT / "web" / "src" / "data"
UA = {"User-Agent": "siaga-banjir-build/1.0"}

# Cekungan Bandung beserta pegunungan yang mengelilinginya: lon barat, lat utara, lon timur, lat selatan.
BBOX = (107.10, -6.68, 107.95, -7.35)
# Jawa Barat utuh dengan sedikit laut dan provinsi tetangga sebagai konteks. Jarak titiknya dipilih supaya tepi
# maket jatuh tepat di garis grid (kolom 186 dan 330, baris 164 dan 278), juga saat grid dijarangkan dua kali.
S_LON = (BBOX[2] - BBOX[0]) / 144
S_LAT = (BBOX[1] - BBOX[3]) / 114
BBOX_JABAR = (BBOX[0] - 186 * S_LON, BBOX[1] + 164 * S_LAT, BBOX[0] + 356 * S_LON, BBOX[1] - 225 * S_LAT)
LAT_TENGAH = (BBOX[1] + BBOX[3]) / 2
KM_LON = 111.32 * math.cos(math.radians(LAT_TENGAH))
KM_LAT = 110.57

SUNGAI_MAKET = {"Ci Kapundung": "Cikapundung", "Ci Sangkuy": "Cisangkuy", "Ci Keruh": "Cikeruh",
                "Ci Tarik": "Citarik", "Ci Durian": "Cidurian", "Ci Mahi": "Cimahi"}
SUNGAI_JABAR = ["Citarum", "Cimanuk", "Citanduy", "Ciliwung", "Cisadane"]
WADUK = ["Saguling", "Cirata", "Jatiluhur", "Jatigede"]
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
GEOB = ("https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc"
        "/gbOpen/IDN/ADM2/geoBoundaries-IDN-ADM2_simplified.geojson")
KAB_JABAR = ["Bandung", "Bandung Barat", "Bekasi", "Bogor", "Ciamis", "Cianjur", "Cirebon", "Garut", "Indramayu",
             "Karawang", "Kuningan", "Majalengka", "Pangandaran", "Purwakarta", "Subang", "Sukabumi", "Sumedang",
             "Tasikmalaya"]
KOTA_JABAR = ["Kota Bandung", "Kota Banjar", "Kota Bekasi", "Kota Bogor", "Kota Cimahi", "Kota Cirebon",
              "Kota Depok", "Kota Sukabumi", "Kota Tasikmalaya"]

# Titik acuan penampang. Puncak gunung dicari ulang dari data elevasi di sekitar titik ini.
TANGKUBAN = (-6.760, 107.610)
MALABAR = (-7.130, 107.645)
PENANDA = {"Lembang": (-6.8117, 107.6176), "Kota Bandung": (-6.9218, 107.6070), "Dayeuhkolot": (-6.9874, 107.6266)}


def nama_lengkap(nama_geob):
    return nama_geob if nama_geob.startswith("Kota ") else f"Kabupaten {nama_geob}"


NAMA = sorted(nama_lengkap(n) for n in KAB_JABAR + KOTA_JABAR)
INDEKS = {nm: k for k, nm in enumerate(NAMA, start=1)}


class Grid:
    """Grid elevasi persegi; titik (0, 0) di pojok barat laut, jarak antartitik sama dalam km."""

    def __init__(self, bbox, w, h=None):
        self.bbox = bbox
        self.w = w
        self.h = h or round(w * ((bbox[1] - bbox[3]) * KM_LAT) / ((bbox[2] - bbox[0]) * KM_LON))

    def ke_piksel(self, lon, lat):
        """Koordinat ke piksel grid; pusat piksel i berimpit dengan titik grid ke-i."""
        b = self.bbox
        return ((lon - b[0]) / (b[2] - b[0]) * (self.w - 1) + 0.5,
                (b[1] - lat) / (b[1] - b[3]) * (self.h - 1) + 0.5)

    def ke_lonlat(self, i, j):
        b = self.bbox
        return b[0] + i / (self.w - 1) * (b[2] - b[0]), b[1] - j / (self.h - 1) * (b[1] - b[3])


MAKET = Grid(BBOX, 320)
JABAR = Grid(BBOX_JABAR, 543, 390)


# ----------------------------------------------------------------------------- unduhan
def unduh(url, nama):
    p = CACHE / nama
    if p.exists():
        return p.read_bytes()
    for coba in range(4):
        try:
            r = requests.get(url, headers=UA, timeout=180)
            r.raise_for_status()
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(r.content)
            return r.content
        except requests.RequestException:
            if coba == 3:
                raise
            time.sleep(5 * (coba + 1))


def overpass(query, nama):
    p = CACHE / nama
    if p.exists():
        return json.loads(p.read_bytes())
    galat = None
    for server in OVERPASS * 2:
        try:
            r = requests.post(server, data={"data": f"[out:json][timeout:300];{query}out geom;"}, headers=UA,
                              timeout=320)
            r.raise_for_status()
            if not r.content.lstrip().startswith(b"{"):
                raise requests.RequestException(r.text[:200])
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(r.content)
            return json.loads(r.content)
        except requests.RequestException as e:
            galat = e
            time.sleep(8)
    raise galat


# ----------------------------------------------------------------------------- geometri
def rdp(titik, eps):
    """Ramer-Douglas-Peucker untuk menyederhanakan garis."""
    if len(titik) < 3:
        return titik
    a, b = np.asarray(titik[0]), np.asarray(titik[-1])
    p = np.asarray(titik)
    ab = b - a
    n = np.hypot(*ab)
    d = np.abs(ab[0] * (p[:, 1] - a[1]) - ab[1] * (p[:, 0] - a[0])) / n if n else np.hypot(*(p - a).T)
    i = int(np.argmax(d))
    if d[i] > eps:
        return rdp(titik[:i + 1], eps)[:-1] + rdp(titik[i:], eps)
    return [titik[0], titik[-1]]


def rapatkan(titik, langkah):
    """Menambah titik supaya garis bisa mengikuti kontur medan."""
    hasil = [titik[0]]
    for (x0, y0), (x1, y1) in zip(titik, titik[1:]):
        n = max(1, int(math.ceil(math.hypot(x1 - x0, y1 - y0) / langkah)))
        hasil += [(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n) for k in range(1, n + 1)]
    return hasil


def di_dalam(lon, lat, bbox, sisip=0.0):
    return bbox[0] + sisip <= lon <= bbox[2] - sisip and bbox[3] + sisip <= lat <= bbox[1] - sisip


def potong(titik, simpan, desimal=5):
    """Memecah garis menjadi bagian-bagian yang titiknya memenuhi syarat simpan(lon, lat)."""
    bagian, cur = [], []
    for lon, lat in titik:
        if simpan(lon, lat):
            cur.append((round(lon, desimal), round(lat, desimal)))
        elif cur:
            if len(cur) > 1:
                bagian.append(cur)
            cur = []
    if len(cur) > 1:
        bagian.append(cur)
    return bagian


def cincin_luar(geom):
    if geom["type"] == "Polygon":
        return [geom["coordinates"][0]]
    return [poly[0] for poly in geom["coordinates"]]


def semua_cincin(geom):
    if geom["type"] == "Polygon":
        return geom["coordinates"]
    return [r for poly in geom["coordinates"] for r in poly]


def luas(geom):
    total = 0.0
    for c in cincin_luar(geom):
        x, y = np.asarray(c).T
        total += abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2
    return total


def kotak(geom):
    t = np.asarray([p for c in cincin_luar(geom) for p in c])
    return [round(float(t[:, 0].min()), 4), round(float(t[:, 1].max()), 4),
            round(float(t[:, 0].max()), 4), round(float(t[:, 1].min()), 4)]


def gabung_segmen(segmen):
    """Menyambung potongan way OSM menjadi cincin tertutup."""
    kunci = lambda t: (round(t[0], 7), round(t[1], 7))  # noqa: E731
    sisa = [[kunci(t) for t in s] for s in segmen if len(s) > 1]
    cincin = []
    while sisa:
        cur = sisa.pop(0)
        ubah = True
        while ubah and cur[0] != cur[-1]:
            ubah = False
            for k, s in enumerate(sisa):
                if s[0] == cur[-1]:
                    cur += s[1:]
                elif s[-1] == cur[-1]:
                    cur += s[::-1][1:]
                elif s[-1] == cur[0]:
                    cur = s + cur[1:]
                elif s[0] == cur[0]:
                    cur = s[::-1] + cur[1:]
                else:
                    continue
                sisa.pop(k)
                ubah = True
                break
        if len(cur) > 3:
            cincin.append(cur)
    return cincin


def km_garis(t):
    return sum(math.hypot((b[0] - a[0]) * KM_LON, (b[1] - a[1]) * KM_LAT) for a, b in zip(t, t[1:]))


def rantai_hilir(ways, toleransi=0.012):
    """Menyambung way sungai OSM (arahnya mengikuti aliran) menjadi garis dari hulu ke hilir."""
    dekat = lambda p, q: abs(p[0] - q[0]) < toleransi and abs(p[1] - q[1]) < toleransi  # noqa: E731
    sisa = sorted((list(w) for w in ways if len(w) > 1), key=km_garis, reverse=True)
    hasil = []
    while sisa:
        cur = sisa.pop(0)
        ubah = True
        while ubah:
            ubah = False
            for k, s in enumerate(sisa):
                if dekat(s[0], cur[-1]):
                    cur = cur + s[1:]
                elif dekat(s[-1], cur[0]):
                    cur = s + cur[1:]
                else:
                    continue
                sisa.pop(k)
                ubah = True
                break
        hasil.append(cur)
    return sorted(hasil, key=km_garis, reverse=True)


# ----------------------------------------------------------------------------- relief
def relief(grid, z, halus_mosaik=0.0, halus=0.6):
    n = 2 ** z * 256
    lon2x = lambda lon: (lon + 180) / 360 * n  # noqa: E731
    lat2y = lambda lat: (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n  # noqa: E731,E501
    b = grid.bbox
    tx0, tx1 = int(lon2x(b[0] - 0.01) // 256), int(lon2x(b[2] + 0.01) // 256)
    ty0, ty1 = int(lat2y(b[1] + 0.01) // 256), int(lat2y(b[3] - 0.01) // 256)
    mosaik = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256))
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            png = unduh(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png",
                        f"terrarium_{z}_{tx}_{ty}.png")
            a = np.asarray(Image.open(io.BytesIO(png)).convert("RGB")).astype(float)
            mosaik[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = \
                a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    if halus_mosaik:
        mosaik = ndimage.gaussian_filter(mosaik, halus_mosaik)
    jj, ii = np.mgrid[0:grid.h, 0:grid.w]
    lon, lat = grid.ke_lonlat(ii, jj)
    px = (lon + 180) / 360 * n - tx0 * 256
    py = (1 - np.log(np.tan(np.radians(lat)) + 1 / np.cos(np.radians(lat))) / np.pi) / 2 * n - ty0 * 256
    elev = ndimage.map_coordinates(mosaik, [py, px], order=1)
    return ndimage.gaussian_filter(elev, halus) if halus else elev


def gambar_masker(grid, fitur, waduk, dasar, daratan_lain=()):
    """Indeks wilayah per titik grid. Wilayah terluas digambar dulu supaya enklave tidak tertimpa."""
    m = Image.new("L", (grid.w, grid.h), dasar)
    g = ImageDraw.Draw(m)
    for geom in daratan_lain:
        for c in cincin_luar(geom):
            g.polygon([grid.ke_piksel(lon, lat) for lon, lat in c], fill=0)
    for nm in sorted(fitur, key=lambda n: -luas(fitur[n])):
        for c in cincin_luar(fitur[nm]):
            g.polygon([grid.ke_piksel(lon, lat) for lon, lat in c], fill=INDEKS[nama_lengkap(nm)])
    for c in waduk:
        g.polygon([grid.ke_piksel(lon, lat) for lon, lat in c], fill=255)
    return np.asarray(m).copy()


def titik_label(grid, m, k):
    """Titik terjauh dari tepi wilayah, supaya label jatuh di tengah wilayah."""
    jarak = ndimage.distance_transform_edt(m == k)
    j, i = np.unravel_index(int(np.argmax(jarak)), jarak.shape)
    lon, lat = grid.ke_lonlat(i, j)
    return [round(float(lon), 4), round(float(lat), 4)]


def sampel(elev, grid, lon, lat):
    x, y = grid.ke_piksel(lon, lat)
    return float(ndimage.map_coordinates(elev, [[y - 0.5], [x - 0.5]], order=1)[0])


# ----------------------------------------------------------------------------- utama
def main():
    PETA.mkdir(parents=True, exist_ok=True)
    DATA_WEB.mkdir(parents=True, exist_ok=True)

    geob = json.loads(unduh(GEOB, "geoBoundaries-IDN-ADM2_simplified.geojson"))
    fitur = {f["properties"]["shapeName"]: f["geometry"] for f in geob["features"]
             if f["properties"]["shapeName"] in KAB_JABAR + KOTA_JABAR}
    assert len(fitur) == 27, sorted(fitur)
    lain = []
    for f in geob["features"]:
        if f["properties"]["shapeName"] in fitur:
            continue
        k = kotak(f["geometry"])
        if k[0] < BBOX_JABAR[2] and k[2] > BBOX_JABAR[0] and k[3] < BBOX_JABAR[1] and k[1] > BBOX_JABAR[3]:
            lain.append(f["geometry"])

    q_waduk = "(" + "".join(f'nwr["natural"="water"]["name"~"{n}"]({BBOX_JABAR[3]},{BBOX_JABAR[0]},{BBOX_JABAR[1]},'
                            f'{BBOX_JABAR[2]});' for n in WADUK) + ");"
    waduk_osm = overpass(q_waduk, "waduk_jabar.json")
    cincin_waduk, waduk = [], []
    for e in waduk_osm["elements"]:
        luar = [[(g["lon"], g["lat"]) for g in m["geometry"]] for m in e.get("members", [])
                if m.get("role") == "outer" and m.get("geometry")]
        for c in gabung_segmen(luar):
            cincin_waduk.append(c)
            waduk.append({"nama": e["tags"]["name"], "cincin": [list(t) for t in rdp(c, 0.0008)]})

    # --- maket Cekungan Bandung (resolusi tinggi)
    elev = np.clip(relief(MAKET, 11), 0, 65535)
    (PETA / "relief.bin").write_bytes(np.round(elev).astype("<u2").tobytes())
    m = gambar_masker(MAKET, fitur, cincin_waduk, 0)
    (PETA / "wilayah.bin").write_bytes(m.astype(np.uint8).tobytes())
    dalam_maket = [nm for nm in NAMA if (m == INDEKS[nm]).any()]
    label = {nm: titik_label(MAKET, m, INDEKS[nm]) for nm in dalam_maket}

    batas = {}
    for nm in fitur:
        bagian = []
        for c in cincin_luar(fitur[nm]):
            bagian += potong(rapatkan(rdp([tuple(t) for t in c], 0.0006), 0.003),
                             lambda lon, lat: di_dalam(lon, lat, BBOX, 0.0005))
        if bagian:
            batas[nama_lengkap(nm)] = bagian

    q_sungai = "(" + "".join(f'way["waterway"="river"]["name"="{n}"]({BBOX[3]},{BBOX[0]},{BBOX[1]},{BBOX[2]});'
                             for n in SUNGAI_MAKET) + ");"
    sungai_osm = overpass(q_sungai, "sungai_maket.json") if not (CACHE / "sungai.json").exists() \
        else json.loads((CACHE / "sungai.json").read_bytes())
    sungai = []
    for e in sungai_osm["elements"]:
        nm = e.get("tags", {}).get("name")
        if nm in SUNGAI_MAKET:
            garis = rdp([(g["lon"], g["lat"]) for g in e["geometry"]], 0.0004)
            for bag in potong(rapatkan(garis, 0.003), lambda lon, lat: di_dalam(lon, lat, BBOX, 0.0005)):
                sungai.append({"nama": SUNGAI_MAKET[nm], "titik": [list(t) for t in bag]})

    # --- Jawa Barat utuh (resolusi kasar) untuk konteks dan kamera
    elev_j = relief(JABAR, 9, halus_mosaik=1.0, halus=0.5)
    m_j = gambar_masker(JABAR, fitur, cincin_waduk, 254, lain)
    darat = m_j != 254
    elev_j = np.where(darat, np.clip(elev_j, 3, 65535), 0)
    biner = np.round(elev_j).astype("<u2").tobytes() + m_j.astype(np.uint8).tobytes()
    (PETA / "jabar.bin").write_bytes(biner)
    (PETA / "jabar.bin.gz").write_bytes(gzip.compress(biner, 9, mtime=0))

    info = {}
    for nm in NAMA:
        k = INDEKS[nm]
        geom = fitur[nm if nm.startswith("Kota ") else nm.removeprefix("Kabupaten ")]
        lbl = label[nm] if nm in label and all(di_dalam(lon, lat, BBOX) for lon, lat in
                                                 [kotak(geom)[:2], kotak(geom)[2:]]) else titik_label(JABAR, m_j, k)
        info[nm] = {"label": lbl, "kotak": kotak(geom), "tinggi": round(float(elev_j[m_j == k].max()))}

    batas_jabar = {}
    for nm_g, geom in fitur.items():
        bagian = []
        for c in cincin_luar(geom):
            bagian += potong(rdp([tuple(t) for t in c], 0.0012),
                             lambda lon, lat: not di_dalam(lon, lat, BBOX, 0.004), desimal=4)
        if bagian:
            batas_jabar[nama_lengkap(nm_g)] = [[list(t) for t in b] for b in bagian]

    q_sj = "(" + "".join(f'way["waterway"="river"]["name"="{n}"]({BBOX_JABAR[3]},{BBOX_JABAR[0]},{BBOX_JABAR[1]},'
                         f'{BBOX_JABAR[2]});' for n in
                         [v for n in ["tarum", "manuk", "tanduy", "liwung", "sadane"]
                          for v in (f"Ci {n.title()}", f"Ci{n}", f"Sungai Ci{n}")]) + ");"
    sj_osm = overpass(q_sj, "sungai_jabar.json")
    per_sungai = {}
    for e in sj_osm["elements"]:
        nm = e["tags"]["name"].removeprefix("Sungai ")
        nm = "Ci" + nm[3:].lower() if nm.startswith("Ci ") else nm
        per_sungai.setdefault(nm, []).append([(g["lon"], g["lat"]) for g in e["geometry"]])
    sungai_jabar = []
    for nm in SUNGAI_JABAR:
        for r in rantai_hilir(per_sungai.get(nm, [])):
            if km_garis(r) < 15:
                continue
            sungai_jabar.append({"nama": nm, "utama": nm == "Citarum", "km": round(km_garis(r), 1),
                                 "titik": [[round(lon, 5), round(lat, 5)] for lon, lat in rdp(r, 0.0004)]})

    hasil = {
        "w": MAKET.w, "h": MAKET.h, "bbox": BBOX, "kmLon": KM_LON, "kmLat": KM_LAT,
        "elev": {"min": float(elev.min()), "max": float(elev.max())},
        "wilayah": NAMA, "label": label, "batas": batas, "sungai": sungai, "waduk": waduk,
        "jabar": {"w": JABAR.w, "h": JABAR.h, "bbox": BBOX_JABAR,
                  "elev": {"min": float(elev_j.min()), "max": float(elev_j.max())}},
        "info": info, "batasJabar": batas_jabar, "sungaiJabar": sungai_jabar,
    }
    (PETA / "relief.json").write_text(json.dumps(hasil, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # --- peta ringkas Jawa Barat (SVG)
    semua = [t for g in fitur.values() for c in cincin_luar(g) for t in c]
    lon0, lon1 = min(t[0] for t in semua), max(t[0] for t in semua)
    lat0, lat1 = max(t[1] for t in semua), min(t[1] for t in semua)
    kos = math.cos(math.radians((lat0 + lat1) / 2))
    skala = 1000 / ((lon1 - lon0) * kos)
    proj = lambda lon, lat: ((lon - lon0) * kos * skala, (lat0 - lat) * skala)  # noqa: E731
    tinggi_svg = (lat0 - lat1) * skala

    def path(cincin_list):
        d = []
        for c in cincin_list:
            p = rdp([proj(lon, lat) for lon, lat in c], 0.45)
            if len(p) >= 3:
                d.append("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in p) + "Z")
        return "".join(d)

    kanvas = 600
    jabar = []
    for nm, g in fitur.items():
        r = Image.new("L", (kanvas, int(kanvas * tinggi_svg / 1000) + 1), 0)
        ImageDraw.Draw(r).polygon([(x * kanvas / 1000, y * kanvas / 1000) for x, y in
                                   (proj(lon, lat) for lon, lat in max(cincin_luar(g), key=len))], fill=1)
        jarak = ndimage.distance_transform_edt(np.asarray(r))
        j, i = np.unravel_index(int(np.argmax(jarak)), jarak.shape)
        jabar.append({"nama": nama_lengkap(nm), "d": path(semua_cincin(g)),
                      "cx": round(i * 1000 / kanvas, 1), "cy": round(j * 1000 / kanvas, 1)})
    air = [{"nama": w_["nama"], "d": path([w_["cincin"]])} for w_ in waduk]
    (DATA_WEB / "jabar.json").write_text(json.dumps(
        {"viewBox": f"0 0 1000 {tinggi_svg:.0f}", "wilayah": sorted(jabar, key=lambda d: d["nama"]), "waduk": air},
        ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # --- penampang utara-selatan
    def puncak(lat, lon, r):
        best = None
        for dlat in np.linspace(-r, r, 41):
            for dlon in np.linspace(-r, r, 41):
                e = sampel(elev, MAKET, lon + dlon, lat + dlat)
                if best is None or e > best[0]:
                    best = (e, lat + dlat, lon + dlon)
        return best[1], best[2]

    a, b = puncak(*TANGKUBAN, 0.025), puncak(*MALABAR, 0.035)
    km = lambda p, q: math.hypot((q[1] - p[1]) * KM_LON, (q[0] - p[0]) * KM_LAT)  # noqa: E731
    panjang = km(a, b)
    titik = []
    for t in np.linspace(0, 1, 260):
        lat, lon = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        titik.append([round(t * panjang, 2), round(sampel(elev, MAKET, lon, lat))])

    def proyeksi(lat, lon):
        ux, uy = (b[1] - a[1]) * KM_LON, (b[0] - a[0]) * KM_LAT
        vx, vy = (lon - a[1]) * KM_LON, (lat - a[0]) * KM_LAT
        t = (ux * vx + uy * vy) / (ux * ux + uy * uy)
        jarak = abs(ux * vy - uy * vx) / math.hypot(ux, uy)
        return t * panjang, jarak

    penanda = [{"nama": "Tangkuban Parahu", "km": 0, "jenis": "puncak"}]
    for nm, (lat, lon) in PENANDA.items():
        pos, jarak = proyeksi(lat, lon)
        if jarak < 3:
            penanda.append({"nama": nm, "km": round(pos, 2), "jenis": "tempat"})
    silang = None
    citarum = next(s for s in sungai_jabar if s["utama"])
    for lon, lat in rapatkan(citarum["titik"], 0.003):
        pos, jarak = proyeksi(lat, lon)
        if 0 < pos < panjang and (silang is None or jarak < silang[1]):
            silang = (pos, jarak)
    if silang and silang[1] < 1.5:
        penanda.append({"nama": "Sungai Citarum", "km": round(silang[0], 2), "jenis": "sungai"})
    penanda.append({"nama": "Gunung Malabar", "km": round(panjang, 2), "jenis": "puncak"})
    for p in penanda:
        p["elev"] = round(float(np.interp(p["km"], [t[0] for t in titik], [t[1] for t in titik])))
    (DATA_WEB / "penampang.json").write_text(json.dumps(
        {"panjangKm": round(panjang, 2), "titik": titik, "penanda": sorted(penanda, key=lambda p: p["km"])},
        ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"maket {MAKET.w}x{MAKET.h}, elevasi {elev.min():.0f}-{elev.max():.0f} m, {len(dalam_maket)} wilayah, "
          f"{len(sungai)} ruas anak sungai")
    print(f"jabar {JABAR.w}x{JABAR.h} ({(BBOX_JABAR[2] - BBOX_JABAR[0]) * KM_LON / (JABAR.w - 1):.2f} km), "
          f"elevasi maks {elev_j.max():.0f} m, laut {100 * (~darat).mean():.0f}%, "
          f"{len(biner) / 1e3:.0f} KB -> {len(gzip.compress(biner, 9)) / 1e3:.0f} KB gzip")
    print("sungai jabar:", [(s["nama"], s["km"], len(s["titik"])) for s in sungai_jabar])
    print("waduk:", sorted({w_["nama"] for w_ in waduk}))
    print("penanda:", [(p["nama"], p["km"], p["elev"]) for p in penanda])


if __name__ == "__main__":
    main()
