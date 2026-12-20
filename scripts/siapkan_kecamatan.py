"""Menyiapkan batas dan nama kecamatan Jawa Barat untuk mode Kecamatan di maket 3D. Hasilnya ikut di-commit.

Sumber batas: batas administrasi Indonesia (COD-AB) dari Badan Pusat Statistik, disebarkan OCHA lewat HDX dengan
lisensi CC BY-IGO. Dari zip 376 MB itu hanya berkas kecamatan (idn_admin3) yang dibaca lewat permintaan HTTP Range,
lalu disaring ke Jawa Barat (kode BPS 32). Hasil saringan disimpan di data/raw/_cache_peta agar tidak diunduh ulang.

Batas disimpan sebagai busur bersama seperti TopoJSON: garis di antara dua kecamatan hanya ada satu, jadi setelah
disederhanakan kedua sisinya tetap berimpit. Hari banjir tiap kecamatan dihitung dari koordinat laporan DIBI/BPBD
2020-2025 (bukan dari nama kecamatan di laporan yang penulisannya tidak seragam).

Hasil:
  web/public/peta/kecamatan.json  busur batas, cincin, titik label, luas, dan hari banjir tiap kecamatan
  web/src/data/kecamatan.json     nama kecamatan dan kab/kotanya, untuk pencarian di pilihan wilayah

    python scripts/siapkan_kecamatan.py
"""
import heapq
import io
import json
import math
import struct
import zipfile
import zlib
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd
import requests

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "raw" / "_cache_peta"
PETA = ROOT / "web" / "public" / "peta"
DATA_WEB = ROOT / "web" / "src" / "data"
LAPORAN = ROOT / "data" / "raw" / "Flood_report_Raw_2020-2025.xlsx"
UA = {"User-Agent": "siaga-banjir-build/1.0"}

ZIP_HDX = ("https://data.humdata.org/dataset/84a1d98a-790b-4d66-9d14-bbfa48500802/resource/"
           "54b70ea8-1606-45b3-8f71-fbfb22734559/download/idn_admin_boundaries.geojson.zip")
ANGGOTA = "idn_admin3.geojson"
MENTAH = CACHE / "hdx_idn_admin3_jabar.jsonl"

KUANTUM = 10 ** 6       # topologi dikunci di 1e-6 derajat
SKALA = 10 ** 4         # keluaran dalam 1e-4 derajat (sekitar 11 m)
ASAL = (106.0, -8.0)
EPS = 2.5e-4            # toleransi penyederhanaan garis, sekitar 28 m
KM_LAT = 110.57
KM_LON = 111.32 * math.cos(math.radians(-6.9))


# ----------------------------------------------------------------------------- unduhan
class BerkasJauh(io.RawIOBase):
    """Berkas di server yang dibaca sepotong-sepotong lewat HTTP Range, cukup untuk membaca daftar isi zip."""

    def __init__(self, sesi, url):
        r = sesi.get(url, headers={"Range": "bytes=0-0"}, timeout=60)
        r.raise_for_status()
        self.sesi, self.url, self.pos = sesi, r.url, 0
        self.ukuran = int(r.headers["Content-Range"].split("/")[1])

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.ukuran + off
        return self.pos

    def read(self, n=-1):
        if n < 0:
            n = self.ukuran - self.pos
        if n == 0 or self.pos >= self.ukuran:
            return b""
        akhir = min(self.pos + n, self.ukuran) - 1
        r = self.sesi.get(self.url, headers={"Range": f"bytes={self.pos}-{akhir}"}, timeout=120)
        r.raise_for_status()
        self.pos += len(r.content)
        return r.content


def ambil_kecamatan_jabar():
    if MENTAH.exists():
        return [json.loads(b) for b in MENTAH.read_text(encoding="utf-8").splitlines() if b]
    sesi = requests.Session()
    sesi.headers.update(UA)
    berkas = BerkasJauh(sesi, ZIP_HDX)
    info = zipfile.ZipFile(berkas).getinfo(ANGGOTA)
    berkas.seek(info.header_offset)
    kepala = berkas.read(30)
    n, m = struct.unpack("<HH", kepala[26:30])
    mulai = info.header_offset + 30 + n + m
    print(f"mengunduh {ANGGOTA}: {info.compress_size / 1e6:.1f} MB terkompresi", flush=True)
    # Diunduh per potongan 8 MB ke berkas sementara supaya bisa dilanjutkan bila koneksi putus.
    sementara = CACHE / f"{ANGGOTA}.deflate.part"
    sementara.parent.mkdir(parents=True, exist_ok=True)
    potong = 8 << 20
    with open(sementara, "ab") as tulis:
        while (ada := sementara.stat().st_size) < info.compress_size:
            akhir = min(ada + potong, info.compress_size) - 1
            for coba in range(5):
                try:
                    r = sesi.get(berkas.url, headers={"Range": f"bytes={mulai + ada}-{mulai + akhir}"}, timeout=(15, 60))
                    r.raise_for_status()
                    if len(r.content) != akhir - ada + 1:
                        raise requests.RequestException("potongan tidak utuh")
                    break
                except requests.RequestException:
                    if coba == 4:
                        raise
                    berkas = BerkasJauh(sesi, ZIP_HDX)
            tulis.write(r.content)
            tulis.flush()
            print(f"  {(akhir + 1) / 1e6:.0f} / {info.compress_size / 1e6:.0f} MB", flush=True)
    buka = zlib.decompressobj(-15)
    crc, sisa, simpan = 0, b"", []

    def saring(baris):
        simpan.extend(b.strip().rstrip(b",") for b in baris if b'"adm1_srcid":"ID32"' in b)

    with open(sementara, "rb") as baca:
        while potongan := baca.read(1 << 22):
            data = buka.decompress(potongan)
            crc = zlib.crc32(data, crc)
            *baris, sisa = (sisa + data).split(b"\n")
            saring(baris)
    data = buka.flush()
    crc = zlib.crc32(data, crc)
    saring((sisa + data).split(b"\n"))
    if crc != info.CRC:
        raise RuntimeError("CRC berkas kecamatan tidak cocok; unduhan rusak")
    MENTAH.parent.mkdir(parents=True, exist_ok=True)
    MENTAH.write_bytes(b"\n".join(simpan) + b"\n")
    sementara.unlink()
    return [json.loads(b) for b in simpan]


# ----------------------------------------------------------------------------- geometri
def rdp(titik, eps):
    """Ramer-Douglas-Peucker tanpa rekursi; titik awal dan akhir selalu dipertahankan."""
    p = np.asarray(titik, dtype=float)
    if len(p) < 3:
        return list(range(len(p)))
    simpan = np.zeros(len(p), bool)
    simpan[[0, -1]] = True
    tumpuk = [(0, len(p) - 1)]
    while tumpuk:
        i, j = tumpuk.pop()
        if j - i < 2:
            continue
        a, b = p[i], p[j]
        ab = b - a
        n = math.hypot(*ab)
        q = p[i + 1:j]
        d = np.abs(ab[0] * (q[:, 1] - a[1]) - ab[1] * (q[:, 0] - a[0])) / n if n else np.hypot(*(q - a).T)
        k = int(np.argmax(d))
        if d[k] > eps:
            simpan[i + 1 + k] = True
            tumpuk += [(i, i + 1 + k), (i + 1 + k, j)]
    return list(np.flatnonzero(simpan))


def sederhanakan(rantai, eps):
    """Rantai tertutup dibelah di titik terjauhnya dulu supaya hasilnya tetap berupa bidang."""
    if rantai[0] != rantai[-1] or len(rantai) < 5:
        return [rantai[i] for i in rdp(rantai, eps)]
    p = np.asarray(rantai, dtype=float)
    k = int(np.argmax(np.hypot(*(p - p[0]).T)))
    a = [rantai[i] for i in rdp(rantai[:k + 1], eps)]
    b = [rantai[k + i] for i in rdp(rantai[k:], eps)]
    return a + b[1:]


def dalam_poligon(x, y, cincin):
    """Uji genap-ganjil untuk banyak titik sekaligus terhadap semua cincin satu kecamatan."""
    hasil = np.zeros(len(x), bool)
    for c in cincin:
        a = c
        b = np.roll(c, -1, axis=0)
        for (xa, ya), (xb, yb) in zip(a, b):
            lintas = (ya > y) != (yb > y)
            if lintas.any():
                xp = xa + (y - ya) * (xb - xa) / (yb - ya if yb != ya else 1e-12)
                hasil ^= lintas & (x < xp)
    return hasil


def polylabel(cincin, presisi=0.04):
    """Titik terjauh dari tepi di dalam bidang (algoritme polylabel Mapbox), dalam km."""
    luar = cincin[0]
    (x0, y0), (x1, y1) = luar.min(0), luar.max(0)
    ukuran = min(x1 - x0, y1 - y0)
    if ukuran <= 0:
        return float(x0), float(y0)
    seg_a = np.concatenate(cincin)
    seg_b = np.concatenate([np.roll(c, -1, axis=0) for c in cincin])
    ab = seg_b - seg_a
    l2 = np.maximum((ab ** 2).sum(1), 1e-12)
    dy = np.where(seg_b[:, 1] == seg_a[:, 1], 1e-12, seg_b[:, 1] - seg_a[:, 1])

    def jarak(x, y):
        t = np.clip(((x - seg_a[:, 0]) * ab[:, 0] + (y - seg_a[:, 1]) * ab[:, 1]) / l2, 0, 1)
        d = np.sqrt(((seg_a[:, 0] + ab[:, 0] * t - x) ** 2 + (seg_a[:, 1] + ab[:, 1] * t - y) ** 2).min())
        lintas = ((seg_a[:, 1] > y) != (seg_b[:, 1] > y)) & (x < seg_a[:, 0] + (y - seg_a[:, 1]) * ab[:, 0] / dy)
        return d if lintas.sum() % 2 else -d

    antre = []

    def tambah(x, y, h):
        d = jarak(x, y)
        heapq.heappush(antre, (-(d + h * math.sqrt(2)), x, y, h, d))

    h = ukuran / 2
    for x in np.arange(x0, x1, ukuran):
        for y in np.arange(y0, y1, ukuran):
            tambah(x + h, y + h, h)
    cx, cy = luar.mean(0)
    terbaik = max((jarak(cx, cy), cx, cy), (jarak((x0 + x1) / 2, (y0 + y1) / 2), (x0 + x1) / 2, (y0 + y1) / 2))
    while antre:
        neg, x, y, h, d = heapq.heappop(antre)
        if d > terbaik[0]:
            terbaik = (d, x, y)
        if -neg - terbaik[0] <= presisi:
            continue
        h /= 2
        for sx in (-h, h):
            for sy in (-h, h):
                tambah(x + sx, y + sy, h)
    return float(terbaik[1]), float(terbaik[2])


def luas_cincin(c):
    x, y = c.T
    return abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2


# ----------------------------------------------------------------------------- utama
def main():
    fitur = ambil_kecamatan_jabar()
    kab = json.loads((PETA / "relief.json").read_text(encoding="utf-8"))["wilayah"]
    diperbarui = max(f["properties"]["updated"] for f in fitur)

    kec = []
    for f in fitur:
        p = f["properties"]
        if p["adm2_srcid"] == "ID3288":
            continue  # Waduk Cirata dicatat BPS sebagai wilayah sendiri; badan air, bukan kab/kota
        nk = p["adm2_name"].strip()
        nk = nk if nk.startswith("Kota ") else f"Kabupaten {nk}"
        if nk not in kab:
            raise ValueError(f"kab/kota tidak dikenal: {nk}")
        g = f["geometry"]
        poligon = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        bentuk = []
        for poli in poligon:
            cincin = []
            for c in poli:
                t = [(round(x * KUANTUM), round(y * KUANTUM)) for x, y in c]
                t = [v for i, v in enumerate(t) if i == 0 or v != t[i - 1]]
                if t[0] == t[-1]:
                    t.pop()
                if len(t) >= 3:
                    cincin.append(t)
            if cincin:
                bentuk.append(cincin)
        kec.append({"nama": " ".join(p["adm3_name"].split()), "kode": p["adm3_srcid"], "kab": kab.index(nk),
                    "luas": p["area_sqkm"], "bentuk": bentuk})
    kec.sort(key=lambda k: (k["kab"], k["nama"]))
    print(flush=True)
    print(f"{len(kec)} kecamatan di {len({k['kab'] for k in kec})} kab/kota")

    # --- topologi: simpul = titik dengan tetangga selain dua; cincin dipotong di simpul menjadi busur
    tetangga = defaultdict(set)
    for k in kec:
        for poli in k["bentuk"]:
            for c in poli:
                for i, v in enumerate(c):
                    w = c[(i + 1) % len(c)]
                    tetangga[v].add(w)
                    tetangga[w].add(v)
    simpul = {v for v, t in tetangga.items() if len(t) != 2}

    busur, tepi, pemakai = [], {}, defaultdict(list)

    def rujuk(rantai, ki):
        j = tepi.get((rantai[0], rantai[1]))
        if j is None:
            j = len(busur)
            busur.append(rantai)
            for a, b in zip(rantai, rantai[1:]):
                tepi[(a, b)] = j
                tepi[(b, a)] = ~j
        pemakai[j if j >= 0 else ~j].append(ki)
        return j

    for ki, k in enumerate(kec):
        k["cincin"] = []
        for poli in k["bentuk"]:
            for c in poli:
                potong = [i for i, v in enumerate(c) if v in simpul]
                if not potong:
                    m = c.index(min(c))
                    putar = c[m:] + c[:m]
                    k["cincin"].append([rujuk(putar + [putar[0]], ki)])
                    continue
                putar = c[potong[0]:] + c[:potong[0]]
                ref, cur = [], [putar[0]]
                for v in putar[1:] + [putar[0]]:
                    cur.append(v)
                    if v in simpul:
                        ref.append(rujuk(cur, ki))
                        cur = [v]
                k["cincin"].append(ref)
    print(f"{len(busur)} busur, {len(simpul)} simpul")

    # --- busur disederhanakan dan dikodekan selisih per titik dalam 1e-4 derajat
    keluar_busur, dalam = [], []
    for j, rantai in enumerate(busur):
        t = sederhanakan([(x / KUANTUM, y / KUANTUM) for x, y in rantai], EPS)
        q = [(round((x - ASAL[0]) * SKALA), round((y - ASAL[1]) * SKALA)) for x, y in t]
        q = [v for i, v in enumerate(q) if i == 0 or v != q[i - 1]] or q[:1]
        if len(q) == 1:
            q.append(q[0])
        datar = [q[0][0], q[0][1]]
        for (xa, ya), (xb, yb) in zip(q, q[1:]):
            datar += [xb - xa, yb - ya]
        keluar_busur.append(datar)
        pakai = pemakai[j]
        dalam.append(kec[pakai[0]]["kab"] if len(pakai) == 2 and pakai[0] != pakai[1]
                     and kec[pakai[0]]["kab"] == kec[pakai[1]]["kab"] else -1)

    def urai(j):
        d = keluar_busur[j if j >= 0 else ~j]
        x, y = np.cumsum(d[0::2]), np.cumsum(d[1::2])
        t = np.stack([x / SKALA + ASAL[0], y / SKALA + ASAL[1]], 1)
        return t if j >= 0 else t[::-1]

    # --- titik label dari bidang terbesar tiap kecamatan, dihitung di cincin yang sudah disederhanakan
    km = np.array([KM_LON, KM_LAT])
    for k in kec:
        cincin_km, i0 = [], 0
        terbesar = (-1.0, 0, 0)
        for poli in k["bentuk"]:
            n = len(poli)
            kelompok = []
            for ref in k["cincin"][i0:i0 + n]:
                t = np.concatenate([urai(j)[:-1] for j in ref])
                kelompok.append(t * km)
            i0 += n
            a = luas_cincin(kelompok[0]) if len(kelompok[0]) >= 3 else 0
            if a > terbesar[0]:
                terbesar = (a, len(cincin_km), len(kelompok))
            cincin_km.append(kelompok)
        kelompok = cincin_km[terbesar[1]]
        x, y = polylabel(kelompok)
        k["label"] = (round(x / KM_LON, 4), round(y / KM_LAT, 4))

    # --- hari banjir per kecamatan dari koordinat laporan
    lap = pd.read_excel(LAPORAN)
    lap = lap.dropna(subset=["latitude", "longitude"])
    lx, ly = lap["longitude"].to_numpy(float), lap["latitude"].to_numpy(float)
    tanggal = pd.to_datetime(lap["event_date"]).dt.date.to_numpy()
    nama_lap = lap["sub_district"].astype(str).str.lower().str.replace(r"[^a-z]", "", regex=True).to_numpy()
    terpakai = np.zeros(len(lap), bool)
    cocok_nama = 0
    for k in kec:
        cincin = [np.array(c, float) / KUANTUM for poli in k["bentuk"] for c in poli]
        semua = np.concatenate(cincin)
        (x0, y0), (x1, y1) = semua.min(0), semua.max(0)
        kandidat = np.flatnonzero((lx >= x0) & (lx <= x1) & (ly >= y0) & (ly <= y1) & ~terpakai)
        di = kandidat[dalam_poligon(lx[kandidat], ly[kandidat], cincin)] if len(kandidat) else kandidat
        terpakai[di] = True
        k["hari"] = len(set(tanggal[di]))
        sendiri = "".join(ch for ch in k["nama"].lower() if ch.isalpha())
        cocok_nama += int((nama_lap[di] == sendiri).sum())
    print(f"laporan masuk ke kecamatan: {terpakai.sum()} dari {len(lap)}; nama kecamatan sama: {cocok_nama}")

    hasil = {
        "sumber": f"Batas kecamatan BPS melalui OCHA HDX (COD-AB Indonesia, CC BY-IGO), diperbarui {diperbarui}",
        "asal": list(ASAL),
        "skala": SKALA,
        "busur": keluar_busur,
        "dalam": dalam,
        "kec": [[k["nama"], k["kab"], k["label"][0], k["label"][1], round(k["luas"], 1), k["hari"], k["cincin"]]
                for k in kec],
    }
    teks = json.dumps(hasil, ensure_ascii=False, separators=(",", ":"))
    (PETA / "kecamatan.json").write_text(teks, encoding="utf-8")
    indeks = {"kab": kab, "kec": [[k["nama"], k["kab"]] for k in kec]}
    (DATA_WEB / "kecamatan.json").write_text(json.dumps(indeks, ensure_ascii=False, separators=(",", ":")),
                                             encoding="utf-8")
    titik = sum(len(b) // 2 for b in keluar_busur)
    print(f"kecamatan.json: {len(teks) / 1e3:.0f} KB, gzip {len(zlib.compress(teks.encode(), 9)) / 1e3:.0f} KB, "
          f"{titik} titik; busur di dalam kab/kota: {sum(d >= 0 for d in dalam)}")


if __name__ == "__main__":
    main()
