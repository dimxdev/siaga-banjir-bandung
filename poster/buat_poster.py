"""Membuat poster PNG + PDF dari poster.html.

Pemakaian:  python poster/buat_poster.py

maket_hero.jpg dan maket_cekungan.jpg adalah tangkapan render maket 3D dari situs (build lokal, ?jam=15.30);
motif kontur di kaki poster sama dengan motif latar situs (web/src/assets/motif/kontur.svg).
"""
import asyncio
import base64
import io
from pathlib import Path

import qrcode
from playwright.async_api import async_playwright

DIR = Path(__file__).parent
AKAR = DIR.parent
URL_SITUS = "https://siaga-banjir-bandung.pages.dev"
URL_APP = "https://siaga-banjir-bandung.streamlit.app"


def qr_data_uri(url):
    img = qrcode.make(url, box_size=12, border=1)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def kontur_data_uri(warna):
    svg = (AKAR / "web/src/assets/motif/kontur.svg").read_text(encoding="utf-8").replace('stroke="#000"', f'stroke="{warna}"')
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()


async def main():
    html = (DIR / "poster.html").read_text(encoding="utf-8")
    ganti = {
        "{{QR_SITUS}}": qr_data_uri(URL_SITUS),
        "{{QR_APP}}": qr_data_uri(URL_APP),
        "{{URL_SITUS}}": URL_SITUS.replace("https://", ""),
        "{{URL_APP}}": URL_APP.replace("https://", ""),
        "{{KONTUR}}": kontur_data_uri("#5CC8D2"),
    }
    for k, v in ganti.items():
        html = html.replace(k, v)
    tmp = DIR / "_poster_render.html"
    tmp.write_text(html, encoding="utf-8")
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width": 1123, "height": 1587}, device_scale_factor=3)
        await pg.goto(tmp.resolve().as_uri())
        await pg.wait_for_timeout(2500)
        # Pastikan tidak ada yang terpotong: kaki poster harus berakhir tepat di tepi bawah halaman.
        ukur = await pg.evaluate("""() => {
          const kaki = document.querySelector('.team').getBoundingClientRect();
          const tengah = document.querySelector('.body');
          return { kaki_bawah: Math.round(kaki.bottom), kaki_tinggi: Math.round(kaki.height),
                   sisa_ruang: Math.round(kaki.top - document.querySelector('.coba').getBoundingClientRect().bottom),
                   tengah_meluap: tengah.scrollHeight > tengah.clientHeight };
        }""")
        print("ukuran:", ukur)
        await pg.screenshot(path=str(DIR / "Poster_Dataforge_SiagaBanjir.png"), full_page=False)
        await pg.pdf(path=str(DIR / "Poster_Dataforge_SiagaBanjir.pdf"), width="297mm", height="420mm",
                     print_background=True, page_ranges="1")
        await b.close()
    tmp.unlink()


if __name__ == "__main__":
    asyncio.run(main())
