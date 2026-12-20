"""Mengubah docs/prompt_log.md menjadi PDF rapi (docs/Prompt_Log_Dataforge.pdf)."""
import asyncio
from pathlib import Path

import markdown
from playwright.async_api import async_playwright

DIR = Path(__file__).parent
CSS = """
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap');
body { font-family: 'Plus Jakarta Sans', sans-serif; color: #0B1F33; font-size: 10pt; line-height: 1.55; }
h1 { font-size: 24pt; letter-spacing: -0.02em; margin: 0 0 2px; color: #0A8F9C; }
h1 + p { font-size: 11.5pt; margin: 0 0 14px; color: #4A6272; }
h2 { font-size: 13.5pt; margin: 24px 0 8px; padding-bottom: 5px; border-bottom: 1.5px solid #DDE8EC; break-after: avoid; }
h3 { font-size: 11pt; margin: 16px 0 3px; break-after: avoid; }
h3 + p { margin: 0 0 6px; color: #4A6272; }
blockquote { margin: 6px 0 8px; padding: 9px 13px; background: #EAF3F5; border-radius: 8px;
             font-size: 9.6pt; color: #0B1F33; break-inside: avoid; }
blockquote p { margin: 0; }
ul { margin: 4px 0 8px; padding-left: 18px; }
li { margin: 2px 0; }
table { border-collapse: collapse; width: 100%; font-size: 9.4pt; margin: 4px 0 8px; }
thead { display: none; }
td { padding: 5px 8px; border-bottom: 1px solid #DDE8EC; vertical-align: top; }
td:first-child { width: 120px; color: #4A6272; font-weight: 600; }
code { background: #EAF3F5; padding: 1px 4px; border-radius: 4px; font-size: 8.6pt; }
hr { border: none; border-top: 1px solid #DDE8EC; margin: 18px 0; }
"""


async def main():
    body = markdown.markdown((DIR / "prompt_log.md").read_text(encoding="utf-8"), extensions=["tables"])
    html = f"<!DOCTYPE html><html lang='id'><head><meta charset='utf-8'><style>{CSS}</style></head><body>{body}</body></html>"
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page()
        await pg.set_content(html, wait_until="networkidle")
        await pg.pdf(path=str(DIR / "Prompt_Log_Dataforge.pdf"), format="A4", print_background=True,
                     margin={"top": "18mm", "bottom": "20mm", "left": "17mm", "right": "17mm"},
                     display_header_footer=True, header_template="<span></span>",
                     footer_template="<div style='width:100%;font-size:8px;color:#4A6272;padding:0 17mm;display:flex;justify-content:space-between;font-family:sans-serif'><span>Prompt Log · Dataforge · Siaga Banjir Bandung Raya</span><span><span class='pageNumber'></span> / <span class='totalPages'></span></span></div>")
        await b.close()


asyncio.run(main())
