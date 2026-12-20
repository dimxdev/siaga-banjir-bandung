"""Mengubah docs/prompt_log.md menjadi PDF rapi (docs/Prompt_Log_Dataforge.pdf)."""
import asyncio
from pathlib import Path

import markdown
from playwright.async_api import async_playwright

DIR = Path(__file__).parent
CSS = """
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap');
body { font-family: 'Plus Jakarta Sans', sans-serif; color: #0B1F33; font-size: 10.5pt; line-height: 1.55; }
h1 { font-size: 22pt; letter-spacing: -0.02em; margin: 0 0 6px; color: #0A8F9C; }
h2 { font-size: 13.5pt; margin: 22px 0 8px; padding-bottom: 4px; border-bottom: 1.5px solid #DDE8EC; }
table { border-collapse: collapse; width: 100%; font-size: 9pt; margin: 6px 0 10px; }
th { background: #EAF3F5; text-align: left; padding: 6px 7px; font-weight: 700; }
td { padding: 6px 7px; border-bottom: 1px solid #DDE8EC; vertical-align: top; }
td:first-child, th:first-child { width: 22px; color: #4A6272; }
code { background: #EAF3F5; padding: 1px 4px; border-radius: 4px; font-size: 8.5pt; }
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
                     margin={"top": "18mm", "bottom": "18mm", "left": "16mm", "right": "16mm"})
        await b.close()


asyncio.run(main())
