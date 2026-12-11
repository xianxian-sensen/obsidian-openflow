#!/bin/bash
# design/shot.sh <html> <png> [width] [height]
set -e
HTML="$1"; OUT="$2"; W="${3:-390}"; H="${4:-844}"
/opt/python/bin/python3 - "$HTML" "$OUT" "$W" "$H" <<'PY'
import sys, asyncio
from playwright.async_api import async_playwright
async def main():
    html, out, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width": w, "height": h}, device_scale_factor=2, is_mobile=(w < 600), has_touch=(w < 600))
        await pg.goto('file://' + html, wait_until='load')
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=out)
        await b.close()
asyncio.run(main())
PY
