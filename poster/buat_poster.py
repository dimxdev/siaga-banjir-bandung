"""Membuat poster PNG + PDF dari poster.html.

Pemakaian:  python poster/buat_poster.py https://alamat-aplikasi
"""
import asyncio
import base64
import io
import sys
from pathlib import Path

import qrcode
from playwright.async_api import async_playwright

DIR = Path(__file__).parent


def qr_data_uri(url):
    img = qrcode.make(url, box_size=12, border=1)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


async def main(url):
    html = (DIR / "poster.html").read_text(encoding="utf-8")
    html = html.replace("{{QR}}", qr_data_uri(url)).replace("{{URL}}", url.replace("https://", ""))
    tmp = DIR / "_poster_render.html"
    tmp.write_text(html, encoding="utf-8")
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width": 1123, "height": 1587}, device_scale_factor=3)
        await pg.goto(tmp.resolve().as_uri())
        await pg.wait_for_timeout(2500)
        await pg.screenshot(path=str(DIR / "Poster_Dataforge_SiagaBanjir.png"), full_page=False)
        await pg.pdf(path=str(DIR / "Poster_Dataforge_SiagaBanjir.pdf"), width="297mm", height="420mm",
                     print_background=True, page_ranges="1")
        await b.close()
    tmp.unlink()


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "https://siaga-banjir-bandung.streamlit.app"))
