"""Menyiapkan data peta untuk situs web. Cukup dijalankan sekali; hasilnya ikut di-commit.

Sumber data:
- Elevasi: AWS Terrain Tiles format Terrarium (Mapzen; SRTM NASA dan sumber lain), zoom 11.
- Batas kab/kota: geoBoundaries IDN ADM2 (BPS, WFP, OCHA ROAP; CC BY 3.0 IGO).
- Sungai dan waduk: OpenStreetMap lewat Overpass API (© kontributor OpenStreetMap, ODbL).

Hasil:
  web/public/peta/relief.bin    elevasi uint16 (meter), W x H titik, baris dari utara ke selatan
  web/public/peta/wilayah.bin   indeks wilayah uint8 per titik: 0 = di luar, 255 = waduk
  web/public/peta/relief.json   ukuran grid, bbox, nama wilayah, batas, sungai, titik label
  web/src/data/jabar.json       path SVG 27 kab/kota untuk peta ringkas Jawa Barat
  web/src/data/penampang.json   penampang utara-selatan Tangkuban Parahu sampai Gunung Malabar

    python scripts/siapkan_peta_web.py
"""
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
W = 320
LAT_TENGAH = (BBOX[1] + BBOX[3]) / 2
KM_LON = 111.32 * math.cos(math.radians(LAT_TENGAH))
KM_LAT = 110.57
H = round(W * ((BBOX[1] - BBOX[3]) * KM_LAT) / ((BBOX[2] - BBOX[0]) * KM_LON))

SUNGAI = {"Ci Tarum": "Citarum", "Ci Kapundung": "Cikapundung", "Ci Sangkuy": "Cisangkuy",
          "Ci Keruh": "Cikeruh", "Ci Tarik": "Citarik", "Ci Durian": "Cidurian", "Ci Mahi": "Cimahi"}
OVERPASS = "https://overpass-api.de/api/interpreter"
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


# ----------------------------------------------------------------------------- unduhan
def unduh(url, nama, data=None):
    p = CACHE / nama
    if p.exists():
        return p.read_bytes()
    for coba in range(4):
        try:
            if data:
                r = requests.post(url, data={"data": data}, headers=UA, timeout=240)
            else:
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
    return json.loads(unduh(OVERPASS, nama, data=f"[out:json][timeout:180];{query}out geom;"))


# ----------------------------------------------------------------------------- geometri
def rdp(titik, eps):
    """Ramer-Douglas-Peucker untuk menyederhanakan garis."""
    if len(titik) < 3:
        return titik
    a, b = np.asarray(titik[0]), np.asarray(titik[-1])
    p = np.asarray(titik)
    ab = b - a
    n = np.hypot(*ab)
    d = np.abs(np.cross(ab, p - a)) / n if n else np.hypot(*(p - a).T)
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


def potong_bbox(titik, sisip=0.0005):
    """Memecah garis menjadi bagian-bagian yang berada di dalam bbox."""
    lon0, lat0, lon1, lat1 = BBOX[0] + sisip, BBOX[1] - sisip, BBOX[2] - sisip, BBOX[3] + sisip
    bagian, cur = [], []
    for lon, lat in titik:
        if lon0 <= lon <= lon1 and lat1 <= lat <= lat0:
            cur.append((round(lon, 5), round(lat, 5)))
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


def ke_piksel(lon, lat):
    """Koordinat ke piksel grid; pusat piksel i berimpit dengan titik grid ke-i."""
    x = (lon - BBOX[0]) / (BBOX[2] - BBOX[0]) * (W - 1) + 0.5
    y = (BBOX[1] - lat) / (BBOX[1] - BBOX[3]) * (H - 1) + 0.5
    return x, y


def ke_lonlat(i, j):
    return (BBOX[0] + i / (W - 1) * (BBOX[2] - BBOX[0]), BBOX[1] - j / (H - 1) * (BBOX[1] - BBOX[3]))


def nama_lengkap(nama_geob):
    return nama_geob if nama_geob.startswith("Kota ") else f"Kabupaten {nama_geob}"


# ----------------------------------------------------------------------------- relief
def relief():
    z = 11
    n = 2 ** z * 256
    lon2x = lambda lon: (lon + 180) / 360 * n  # noqa: E731
    lat2y = lambda lat: (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n  # noqa: E731,E501
    tx0, tx1 = int(lon2x(BBOX[0] - 0.01) // 256), int(lon2x(BBOX[2] + 0.01) // 256)
    ty0, ty1 = int(lat2y(BBOX[1] + 0.01) // 256), int(lat2y(BBOX[3] - 0.01) // 256)
    mosaik = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256))
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            png = unduh(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png",
                        f"terrarium_{z}_{tx}_{ty}.png")
            a = np.asarray(Image.open(io.BytesIO(png)).convert("RGB")).astype(float)
            mosaik[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = \
                a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    jj, ii = np.mgrid[0:H, 0:W]
    lon, lat = ke_lonlat(ii, jj)
    px = (lon + 180) / 360 * n - tx0 * 256
    py = (1 - np.log(np.tan(np.radians(lat)) + 1 / np.cos(np.radians(lat))) / np.pi) / 2 * n - ty0 * 256
    elev = ndimage.map_coordinates(mosaik, [py, px], order=1)
    elev = ndimage.gaussian_filter(elev, 0.6)
    return np.clip(elev, 0, 65535)


def sampel(elev, lon, lat):
    x, y = ke_piksel(lon, lat)
    return float(ndimage.map_coordinates(elev, [[y - 0.5], [x - 0.5]], order=1)[0])


# ----------------------------------------------------------------------------- utama
def main():
    PETA.mkdir(parents=True, exist_ok=True)
    DATA_WEB.mkdir(parents=True, exist_ok=True)

    elev = relief()
    (PETA / "relief.bin").write_bytes(np.round(elev).astype("<u2").tobytes())

    geob = json.loads(unduh(GEOB, "geoBoundaries-IDN-ADM2_simplified.geojson"))
    fitur = {f["properties"]["shapeName"]: f["geometry"] for f in geob["features"]
             if f["properties"]["shapeName"] in KAB_JABAR + KOTA_JABAR}
    assert len(fitur) == 27, sorted(fitur)

    # --- wilayah di dalam bbox, digambar dari yang terluas supaya enklave tidak tertimpa
    def luas_bbox(geom):
        luas = 0.0
        for c in cincin_luar(geom):
            for bag in potong_bbox(c):
                luas += len(bag)
        return luas

    dalam = sorted((nm for nm, g in fitur.items() if luas_bbox(g) > 0), key=lambda nm: -luas_bbox(fitur[nm]))
    nama_wilayah = [nama_lengkap(nm) for nm in dalam]
    masker = Image.new("L", (W, H), 0)
    gambar = ImageDraw.Draw(masker)
    for k, nm in enumerate(dalam, start=1):
        for c in cincin_luar(fitur[nm]):
            gambar.polygon([ke_piksel(lon, lat) for lon, lat in c], fill=k)

    waduk_osm = overpass('relation["natural"="water"]["name"~"Saguling|Cirata"]'
                         f"({BBOX[3]},{BBOX[0]},{BBOX[1]},{BBOX[2]});", "waduk.json")
    waduk = []
    for e in waduk_osm["elements"]:
        luar = [[(g["lon"], g["lat"]) for g in m["geometry"]] for m in e["members"]
                if m.get("role") == "outer" and m.get("geometry")]
        for c in gabung_segmen(luar):
            gambar.polygon([ke_piksel(lon, lat) for lon, lat in c], fill=255)
            waduk.append({"nama": e["tags"]["name"], "cincin": [list(t) for t in rdp(c, 0.0008)]})
    m = np.asarray(masker)
    (PETA / "wilayah.bin").write_bytes(m.astype(np.uint8).tobytes())

    # --- titik label: piksel terjauh dari tepi wilayah
    label = {}
    for k, nm in enumerate(nama_wilayah, start=1):
        jarak = ndimage.distance_transform_edt(m == k)
        j, i = np.unravel_index(int(np.argmax(jarak)), jarak.shape)
        lon, lat = ke_lonlat(i, j)
        label[nm] = [round(lon, 4), round(lat, 4)]

    batas = {}
    for nm in dalam:
        bagian = []
        for c in cincin_luar(fitur[nm]):
            bagian += potong_bbox(rapatkan(rdp([tuple(t) for t in c], 0.0006), 0.003))
        batas[nama_lengkap(nm)] = bagian

    sungai_osm = overpass(f'way["waterway"="river"]({BBOX[3]},{BBOX[0]},{BBOX[1]},{BBOX[2]});', "sungai.json")
    sungai = []
    for e in sungai_osm["elements"]:
        nm = e.get("tags", {}).get("name")
        if nm in SUNGAI:
            garis = rdp([(g["lon"], g["lat"]) for g in e["geometry"]], 0.0004)
            for bag in potong_bbox(rapatkan(garis, 0.003)):
                sungai.append({"nama": SUNGAI[nm], "utama": nm == "Ci Tarum", "titik": [list(t) for t in bag]})

    info = {
        "w": W, "h": H, "bbox": BBOX, "kmLon": KM_LON, "kmLat": KM_LAT,
        "elev": {"min": float(elev.min()), "max": float(elev.max())},
        "wilayah": nama_wilayah, "label": label, "batas": batas, "sungai": sungai, "waduk": waduk,
    }
    (PETA / "relief.json").write_text(json.dumps(info, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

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
                e = sampel(elev, lon + dlon, lat + dlat)
                if best is None or e > best[0]:
                    best = (e, lat + dlat, lon + dlon)
        return best[1], best[2]

    a, b = puncak(*TANGKUBAN, 0.025), puncak(*MALABAR, 0.035)
    km = lambda p, q: math.hypot((q[1] - p[1]) * KM_LON, (q[0] - p[0]) * KM_LAT)  # noqa: E731
    panjang = km(a, b)
    titik = []
    for t in np.linspace(0, 1, 260):
        lat, lon = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        titik.append([round(t * panjang, 2), round(sampel(elev, lon, lat))])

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
    for s in sungai:
        if not s["utama"]:
            continue
        for lon, lat in s["titik"]:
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

    print(f"grid {W}x{H}, elevasi {elev.min():.0f}-{elev.max():.0f} m, {len(nama_wilayah)} wilayah dalam bbox, "
          f"{len(sungai)} ruas sungai, {len(waduk)} cincin waduk, penampang {panjang:.1f} km")
    print("penanda:", [(p["nama"], p["km"], p["elev"]) for p in penanda])


if __name__ == "__main__":
    main()
