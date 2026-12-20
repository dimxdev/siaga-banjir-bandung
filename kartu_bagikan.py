"""Membuat kartu status (PNG 1080x1350) untuk dibagikan ke WhatsApp/Instagram."""
import io
import math
import re
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONT_DIR = Path(__file__).parent / "assets" / "fonts"
INK, MUTED, TEAL, BG, LINE = "#0B1F33", "#4A6272", "#0A8F9C", "#F5F9FA", "#DDE8EC"


def _f(berat, ukuran):
    return ImageFont.truetype(str(FONT_DIR / f"PlusJakartaSans-{berat}.ttf"), ukuran)


def pecah_langkah(saran):
    """"A, b, dan c." menjadi daftar langkah; saran berupa kalimat penjelasan (Aman) tetap paragraf."""
    if re.search(r"\.\s", saran):
        return None
    bagian = [t[0].upper() + t[1:] for t in re.split(r",\s*(?:dan\s+)?", saran.rstrip("."))]
    return bagian if len(bagian) > 1 else None


def _logo(sisi):
    """Logo situs (dua gelombang) versi terbalik: kotak putih, gelombang teal, supaya terlihat di pita teal."""
    k = 4  # digambar 4x lalu diperkecil supaya tepinya halus
    im = Image.new("RGBA", (64 * k, 64 * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, 64 * k - 1, 64 * k - 1], radius=16 * k, fill="white")
    for y, alpha in ((27, 120), (38, 255)):
        titik = [((12 + t) * k, (y - 2 + 2 * math.cos(t / 10 * math.pi)) * k) for t in [i / 2 for i in range(81)]]
        d.line(titik, fill=(10, 143, 156, alpha), width=int(4.5 * k), joint="curve")
        for x0, y0 in (titik[0], titik[-1]):
            r = 2.25 * k
            d.ellipse([x0 - r, y0 - r, x0 + r, y0 + r], fill=(10, 143, 156, alpha))
    return im.resize((sisi, sisi), Image.LANCZOS)


def buat_kartu(wilayah, tanggal, status, prob, faktor, saran, warna, warna_soft, warna_skala,
               thr_w, thr_s, url, tinta=None):
    """faktor: list (label, nilai) maksimal 3. warna_skala: (aman, waspada, siaga) hex.
    tinta: warna tulisan status (lebih gelap dari warna isi, sama dengan aplikasi dan situs web)."""
    tinta = tinta or warna
    W, H, M = 1080, 1350, 80
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    skor = lambda x: f"{x:.2f}".replace(".", ",")  # noqa: E731

    # pita atas
    d.rectangle([0, 0, W, 150], fill=TEAL)
    logo = _logo(64)
    img.paste(logo, (M, 43), logo)
    lx = M + 64 + 20
    d.text((lx, 52), "Siaga", font=_f(800, 46), fill="white")
    d.text((lx + d.textlength("Siaga", font=_f(800, 46)), 52), "Banjir", font=_f(800, 46), fill="#BDE7EA")
    d.text((W - M, 64), "Prakiraan risiko banjir", font=_f(500, 26), fill="#E6F7F8", anchor="ra")

    # judul
    d.text((M, 205), tanggal, font=_f(700, 32), fill=TEAL)
    nama = wilayah if d.textlength(wilayah, font=_f(800, 64)) <= W - 2 * M else wilayah.replace("Kabupaten", "Kab.")
    d.text((M, 250), nama, font=_f(800, 64), fill=INK)

    # panel status
    top = 360
    d.rounded_rectangle([M, top, W - M, top + 380], radius=36, fill=warna_soft, outline=warna, width=3)
    d.text((M + 50, top + 42), "Status besok", font=_f(700, 30), fill=tinta)
    d.text((M + 44, top + 76), status, font=_f(800, 150), fill=tinta)
    # skala
    sx0, sx1, sy = M + 50, W - M - 50, top + 275
    lebar = sx1 - sx0
    a, b = sx0 + lebar * thr_w, sx0 + lebar * thr_s
    d.rounded_rectangle([sx0, sy, sx1, sy + 18], radius=9, fill=warna_skala[2])
    d.rectangle([a, sy, b, sy + 18], fill=warna_skala[1])
    d.rounded_rectangle([sx0, sy, a, sy + 18], radius=9, fill=warna_skala[0])
    d.rectangle([a - 10, sy, a, sy + 18], fill=warna_skala[0])
    px = sx0 + lebar * min(max(prob, 0), 1)
    d.rounded_rectangle([px - 4, sy - 14, px + 4, sy + 32], radius=4, fill=INK)
    d.text((sx0, sy + 44), "Aman", font=_f(500, 24), fill=MUTED)
    d.text(((sx0 + sx1) / 2, sy + 44), f"Skor model {skor(prob)}", font=_f(700, 24), fill=INK, anchor="ma")
    d.text((sx1, sy + 44), "Siaga", font=_f(500, 24), fill=MUTED, anchor="ra")

    # faktor
    fy, kol = top + 410, (W - 2 * M - 40) / 3
    for i, (k, v) in enumerate(faktor[:3]):
        x = M + i * (kol + 20)
        d.rounded_rectangle([x, fy, x + kol, fy + 130], radius=24, fill="white", outline=LINE, width=2)
        d.text((x + 28, fy + 24), k, font=_f(500, 23), fill=MUTED)
        d.text((x + 28, fy + 58), v, font=_f(800, 44), fill=INK)

    # saran: langkah bernomor seperti di aplikasi, atau paragraf untuk status Aman
    y = fy + 172
    langkah = pecah_langkah(saran)
    if langkah:
        d.text((M, y), "Yang bisa disiapkan sekarang", font=_f(800, 30), fill=INK)
        y += 56
        for i, t in enumerate(langkah, 1):
            d.ellipse([M, y + 2, M + 34, y + 36], fill=tinta)
            d.text((M + 17, y + 19), str(i), font=_f(800, 21), fill="white", anchor="mm")
            d.text((M + 54, y), t, font=_f(500, 30), fill=INK)
            y += 48
    else:
        for baris in textwrap.wrap(saran, width=54):
            d.text((M, y), baris, font=_f(500, 31), fill=INK)
            y += 46

    # kaki
    d.line([M, H - 150, W - M, H - 150], fill=LINE, width=2)
    d.text((M, H - 122), url.replace("https://", ""), font=_f(700, 28), fill=TEAL)
    d.text((M, H - 80), "Alat bantu kewaspadaan, bukan peringatan resmi. Ikuti BMKG & BPBD.",
           font=_f(500, 23), fill=MUTED)

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
