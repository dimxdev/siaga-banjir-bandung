"""Membuat kartu status (PNG 1080x1350) untuk dibagikan ke WhatsApp/Instagram."""
import io
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONT_DIR = Path(__file__).parent / "assets" / "fonts"
INK, MUTED, TEAL, BG, LINE = "#0B1F33", "#4A6272", "#0A8F9C", "#F5F9FA", "#DDE8EC"


def _f(berat, ukuran):
    return ImageFont.truetype(str(FONT_DIR / f"PlusJakartaSans-{berat}.ttf"), ukuran)


def buat_kartu(wilayah, tanggal, status, prob, faktor, saran, warna, warna_soft, warna_skala,
               thr_w, thr_s, url):
    """faktor: list (label, nilai) maksimal 3. warna_skala: (aman, waspada, siaga) hex."""
    W, H, M = 1080, 1350, 80
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    # pita atas
    d.rectangle([0, 0, W, 150], fill=TEAL)
    d.text((M, 52), "Siaga", font=_f(800, 46), fill="white")
    d.text((M + d.textlength("Siaga", font=_f(800, 46)), 52), "Banjir", font=_f(800, 46), fill="#BDE7EA")
    d.text((W - M, 64), "Prakiraan risiko banjir", font=_f(500, 26), fill="#E6F7F8", anchor="ra")

    # judul
    d.text((M, 205), tanggal, font=_f(700, 32), fill=TEAL)
    nama = wilayah if d.textlength(wilayah, font=_f(800, 64)) <= W - 2 * M else wilayah.replace("Kabupaten", "Kab.")
    d.text((M, 250), nama, font=_f(800, 64), fill=INK)

    # panel status
    top = 370
    d.rounded_rectangle([M, top, W - M, top + 400], radius=36, fill=warna_soft, outline=warna, width=3)
    d.text((M + 50, top + 44), "Status besok", font=_f(700, 30), fill=warna)
    d.text((M + 44, top + 82), status, font=_f(800, 150), fill=warna)
    # skala
    sx0, sx1, sy = M + 50, W - M - 50, top + 290
    lebar = sx1 - sx0
    a, b = sx0 + lebar * thr_w, sx0 + lebar * thr_s
    d.rounded_rectangle([sx0, sy, sx1, sy + 18], radius=9, fill=warna_skala[2])
    d.rectangle([a, sy, b, sy + 18], fill=warna_skala[1])
    d.rounded_rectangle([sx0, sy, a, sy + 18], radius=9, fill=warna_skala[0])
    d.rectangle([a - 10, sy, a, sy + 18], fill=warna_skala[0])
    px = sx0 + lebar * min(max(prob, 0), 1)
    d.rounded_rectangle([px - 4, sy - 14, px + 4, sy + 32], radius=4, fill=INK)
    d.text((sx0, sy + 44), "Aman", font=_f(500, 24), fill=MUTED)
    d.text(((sx0 + sx1) / 2, sy + 44), f"Skor model {prob:.2f}", font=_f(700, 24), fill=INK, anchor="ma")
    d.text((sx1, sy + 44), "Siaga", font=_f(500, 24), fill=MUTED, anchor="ra")

    # faktor
    fy, kol = top + 450, (W - 2 * M - 40) / 3
    for i, (k, v) in enumerate(faktor[:3]):
        x = M + i * (kol + 20)
        d.rounded_rectangle([x, fy, x + kol, fy + 140], radius=24, fill="white", outline=LINE, width=2)
        d.text((x + 28, fy + 26), k, font=_f(500, 23), fill=MUTED)
        d.text((x + 28, fy + 64), v, font=_f(800, 44), fill=INK)

    # saran
    y = fy + 190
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
