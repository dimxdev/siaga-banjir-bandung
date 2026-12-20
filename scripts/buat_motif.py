"""
Motif garis kontur untuk latar situs, dibuat dari data proyek sendiri.

  web/src/assets/motif/kontur.svg   garis ketinggian Cekungan Bandung tiap 50 m, dari relief maket 3D (SRTM)

Semua garis berwarna hitam: situs memakainya sebagai mask-image, jadi warna dan kepekatannya diatur di CSS.
Jalankan dari akar proyek:  python scripts/buat_motif.py [--pratinjau FOLDER]
"""
import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import numpy as np  # noqa: E402
from matplotlib import pyplot as plt  # noqa: E402
from scipy import ndimage  # noqa: E402

AKAR = Path(__file__).resolve().parent.parent
PETA = AKAR / "web/public/peta"
KELUAR = AKAR / "web/src/assets/motif"


def rdp(t: np.ndarray, eps: float) -> np.ndarray:
    """Ramer-Douglas-Peucker tanpa rekursi: buang titik yang menyimpang kurang dari eps dari garis lurus."""
    if len(t) < 3:
        return t
    simpan = np.zeros(len(t), bool)
    simpan[[0, -1]] = True
    tumpuk = [(0, len(t) - 1)]
    while tumpuk:
        i0, i1 = tumpuk.pop()
        if i1 - i0 < 2:
            continue
        a, b = t[i0], t[i1]
        seg = t[i0 + 1 : i1]
        ab = b - a
        n = float(np.hypot(*ab))
        d = np.hypot(*(seg - a).T) if n == 0 else np.abs(ab[0] * (seg[:, 1] - a[1]) - ab[1] * (seg[:, 0] - a[0])) / n
        k = int(np.argmax(d))
        if d[k] > eps:
            m = i0 + 1 + k
            simpan[m] = True
            tumpuk += [(i0, m), (m, i1)]
    return t[simpan]


def panjang(t: np.ndarray) -> float:
    return float(np.hypot(*np.diff(t, axis=0).T).sum()) if len(t) > 1 else 0.0


SKALA = 2  # koordinat ditulis sebagai bilangan bulat setelah dikali 2 (ketelitian setengah sel), berkas jadi kecil


def jalur(t: np.ndarray) -> str:
    q = np.round(t * SKALA).astype(int)
    q = q[np.r_[True, np.any(np.diff(q, axis=0) != 0, axis=1)]]
    return "M" + " ".join(f"{x} {y}" for x, y in q)


def kontur(z: np.ndarray, tingkat, eps: float, minimal: float):
    """Garis kontur per tingkat, sudah disederhanakan. Koordinat = indeks grid (x ke timur, y ke selatan)."""
    fig, ax = plt.subplots()
    cs = ax.contour(z, levels=tingkat)
    hasil = []
    for lv, segs in zip(cs.levels, cs.allsegs):
        garis = [rdp(s, eps) for s in segs if len(s) > 2 and panjang(s) >= minimal]
        hasil.append((float(lv), garis))
    plt.close(fig)
    return hasil


def tulis_svg(nama: str, lebar: float, tinggi: float, lapis: list[tuple[float, list[np.ndarray]]]) -> int:
    """lapis: daftar (tebal garis, garis-garis). Satu <path> per ketebalan supaya ringan dirender."""
    isi = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {lebar * SKALA:g} {tinggi * SKALA:g}" fill="none" stroke="#000" '
        'stroke-linecap="round" stroke-linejoin="round">'
    ]
    for tebal, garis in lapis:
        if garis:
            isi.append(f'<path stroke-width="{tebal * SKALA:g}" d="{"".join(jalur(g) for g in garis)}"/>')
    isi.append("</svg>")
    teks = "".join(isi)
    KELUAR.mkdir(parents=True, exist_ok=True)
    (KELUAR / nama).write_text(teks, encoding="utf-8")
    return len(teks.encode())


def pratinjau(folder: Path | None, nama: str, lebar: float, tinggi: float, lapis, latar="white", warna="#0A8F9C"):
    if not folder:
        return
    folder.mkdir(parents=True, exist_ok=True)
    fig = plt.figure(figsize=(lebar / 40, tinggi / 40), dpi=110)
    ax = fig.add_axes((0, 0, 1, 1))
    ax.set_facecolor(latar)
    fig.patch.set_facecolor(latar)
    for tebal, garis in lapis:
        for g in garis:
            ax.plot(g[:, 0], g[:, 1], color=warna, lw=tebal * 1.6, solid_capstyle="round")
    ax.set_xlim(0, lebar)
    ax.set_ylim(tinggi, 0)
    ax.axis("off")
    fig.savefig(folder / nama.replace(".svg", ".png"), facecolor=latar)
    plt.close(fig)


# ----------------------------------------------------------------------------- kontur cekungan
def buat_kontur(folder):
    info = json.loads((PETA / "relief.json").read_text(encoding="utf-8"))
    w, h = info["w"], info["h"]
    z = np.frombuffer((PETA / "relief.bin").read_bytes(), "<u2").reshape(h, w).astype(float)
    z = ndimage.gaussian_filter(z, 1.1)
    tingkat = np.arange(100, 2700, 50)
    garis = kontur(z, tingkat, eps=0.4, minimal=10)
    # Garis indeks tiap 250 m sedikit lebih tebal, seperti peta topografi.
    tipis = [g for lv, gs in garis if lv % 250 for g in gs]
    tebal = [g for lv, gs in garis if not lv % 250 for g in gs]
    lapis = [(0.45, tipis), (0.9, tebal)]
    ukuran = tulis_svg("kontur.svg", w - 1, h - 1, lapis)
    pratinjau(folder, "kontur.svg", w - 1, h - 1, lapis)
    return ukuran, len(tipis) + len(tebal)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--pratinjau", type=Path, help="folder untuk gambar PNG pratinjau (opsional)")
    a = ap.parse_args()
    ukuran, n = buat_kontur(a.pratinjau)
    print(f"kontur.svg: {n} garis, {ukuran / 1024:.1f} KB")
