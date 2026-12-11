#!/bin/bash
# design/shot-full.sh <html> <png> [width]
set -e
HTML="$1"; OUT="$2"; W="${3:-390}"
/opt/python/bin/python3 - "$HTML" "$OUT" "$W" <<'PY'
import sys, asyncio
from playwright.async_api import async_playwright
async def main():
    html, out, w = sys.argv[1], sys.argv[2], int(sys.argv[3])
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width": w, "height": 900}, device_scale_factor=2, is_mobile=(w < 600), has_touch=(w < 600))
        await pg.goto('file://' + html, wait_until='load')
        await pg.wait_for_timeout(600)
        el = await pg.query_selector('.flow-core-report-body')
        if el:
            await pg.evaluate("() => { const b=document.querySelector('.flow-core-report-body'); const r=document.querySelector('.flow-core-report-root'); if(b){b.style.overflow='visible'; b.style.height='auto';} if(r){r.style.overflow='visible'; r.style.height='auto';} document.body.style.height='auto'; document.documentElement.style.height='auto'; }")
        await pg.screenshot(path=out, full_page=True)
        await b.close()
asyncio.run(main())
PY
