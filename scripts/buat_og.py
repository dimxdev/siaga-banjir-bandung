"""Membuat gambar pratinjau tautan (Open Graph) 1200x630 untuk situs Siaga Banjir.

Gambar tidak memuat tanggal atau status supaya tetap benar kapan pun tautan dibagikan.
Relief Cekungan Bandung digambar dari web/public/peta/relief.bin (data elevasi SRTM).

Jalankan: python scripts/buat_og.py
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
PETA = ROOT / "web" / "public" / "peta"
KELUAR = ROOT / "web" / "public" / "og.png"
FONT = ROOT / "assets" / "fonts"

W, H = 1200, 630
TEAL = (10, 143, 156)
INK = (11, 31, 51)
MUTED = (74, 98, 114)
BG = (245, 249, 250)


def huruf(berat, ukuran):
    return ImageFont.truetype(str(FONT / f"PlusJakartaSans-{berat}.ttf"), ukuran)


def relief_rgba(lebar):
    info = json.loads((PETA / "relief.json").read_text(encoding="utf-8"))
    w, h = info["w"], info["h"]
    elev = np.frombuffer((PETA / "relief.bin").read_bytes(), dtype="<u2").reshape(h, w).astype(float)
    masker = np.frombuffer((PETA / "wilayah.bin").read_bytes(), dtype=np.uint8).reshape(h, w)

    # Hillshade dengan cahaya dari barat laut, tinggi dilebihkan agar lereng terbaca.
    km = info["kmLat"] * (info["bbox"][1] - info["bbox"][3]) / h
    gy, gx = np.gradient(elev * 3.2 / 1000, km)
    nx, ny, nz = -gx, gy, np.ones_like(gx)
    n = np.sqrt(nx**2 + ny**2 + nz**2)
    cahaya = np.array([-0.55, 0.45, 0.7])
    cahaya /= np.linalg.norm(cahaya)
    teduh = np.clip((nx * cahaya[0] + ny * cahaya[1] + nz * cahaya[2]) / n, 0, 1)

    dasar = np.array([232, 242, 243], float)
    tinggi = np.array([252, 253, 253], float)
    t = np.clip((elev - 600) / 1800, 0, 1)[..., None]
    warna = dasar * (1 - t) + tinggi * t
    warna *= (0.7 + 0.36 * teduh)[..., None]
    warna[masker == 255] = (126, 196, 226)
    # Kota Bandung dan sekitarnya diberi rona teal tipis sebagai penanda identitas.
    nama = info["wilayah"]
    for nm in ("Kota Bandung", "Kota Cimahi"):
        if nm in nama:
            k = nama.index(nm) + 1
            warna[masker == k] = warna[masker == k] * 0.75 + np.array(TEAL) * 0.25
    img = Image.fromarray(np.clip(warna, 0, 255).astype(np.uint8), "RGB")

    skala = lebar / w
    img = img.resize((lebar, round(h * skala)), Image.LANCZOS)
    g = ImageDraw.Draw(img)
    bbox = info["bbox"]

    def px(lon, lat):
        return ((lon - bbox[0]) / (bbox[2] - bbox[0]) * img.width, (bbox[1] - lat) / (bbox[1] - bbox[3]) * img.height)

    for s in info["sungai"]:
        titik = [px(*p) for p in s["titik"]]
        if len(titik) > 1:
            g.line(titik, fill=(29, 127, 184), width=4 if s["utama"] else 2, joint="curve")
    return img


def main():
    kanvas = Image.new("RGB", (W, H), BG)
    peta = relief_rgba(580)
    masker = Image.new("L", peta.size, 0)
    ImageDraw.Draw(masker).rounded_rectangle((0, 0, *peta.size), radius=36, fill=255)
    bayang = Image.new("RGBA", (peta.width + 80, peta.height + 80), (0, 0, 0, 0))
    ImageDraw.Draw(bayang).rounded_rectangle((40, 52, peta.width + 40, peta.height + 52), radius=36, fill=(11, 31, 51, 60))
    bayang = bayang.filter(ImageFilter.GaussianBlur(18))
    x0 = W - peta.width - 56
    y0 = (H - peta.height) // 2
    kanvas.paste(bayang, (x0 - 40, y0 - 40), bayang)
    kanvas.paste(peta, (x0, y0), masker)

    g = ImageDraw.Draw(kanvas)
    g.rounded_rectangle((64, 72, 112, 120), radius=12, fill=TEAL)
    for i, alpha in enumerate((150, 255)):
        y = 88 + i * 14
        g.arc((72, y - 6, 88, y + 6), 200, 340, fill=(255, 255, 255), width=4)
        g.arc((88, y - 6, 104, y + 6), 20, 160, fill=(255, 255, 255), width=4)
    g.text((128, 78), "Siaga", font=huruf("800", 34), fill=INK)
    lebar_siaga = g.textlength("Siaga", font=huruf("800", 34))
    g.text((128 + lebar_siaga, 78), "Banjir", font=huruf("800", 34), fill=TEAL)

    judul = huruf("800", 60)
    for i, baris in enumerate(["Risiko banjir", "besok di", "Bandung Raya"]):
        g.text((64, 182 + i * 68), baris, font=judul, fill=INK)
    teks = huruf("500", 24)
    for i, baris in enumerate(["Status Aman, Waspada, atau Siaga", "untuk 27 kabupaten/kota di Jawa", "Barat, diperbarui tiap 3 jam."]):
        g.text((64, 410 + i * 36), baris, font=teks, fill=MUTED)

    x = 64
    for nama, warna in (("Aman", (18, 183, 106)), ("Waspada", (247, 144, 9)), ("Siaga", (240, 68, 56))):
        g.rounded_rectangle((x, 536, x + 18, 554), radius=5, fill=warna)
        g.text((x + 28, 531), nama, font=huruf("700", 22), fill=INK)
        x += 28 + g.textlength(nama, font=huruf("700", 22)) + 30

    KELUAR.parent.mkdir(parents=True, exist_ok=True)
    kanvas.save(KELUAR, optimize=True)
    print(f"{KELUAR.relative_to(ROOT)} {KELUAR.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
