"""Bildschirmfotos und Rauchtest gegen das nachgebaute Home Assistant.

    python3 -m http.server 8765        # im Wurzelordner des Repos
    python3 dev/shots.py [ausgabeordner]

Braucht Playwright (pip install playwright) und Chrome/Chromium.
"""
import asyncio
import json
import os
import shutil
import sys

from playwright.async_api import async_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else "dev/out"
URL = "http://localhost:8765/dev/index.html"
CHROME = shutil.which("google-chrome") or shutil.which("chromium") or shutil.which("chromium-browser")


async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
        pg = await b.new_page(viewport={"width": 1024, "height": 768}, device_scale_factor=2)
        errs = []
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)))
        await pg.goto(URL)
        await pg.wait_for_timeout(1500)

        async def ev(js):
            return await pg.evaluate("(async()=>{const P=window.__panel,r=P.shadowRoot;" + js + "})()")

        async def shot(name, wait=400):
            await pg.wait_for_timeout(wait)
            await pg.screenshot(path=f"{OUT}/{name}.png")

        tap = "const t=(b)=>{b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}))};"
        await shot("uebersicht")
        await ev("r.querySelector('.tile[data-room=\"bad\"]').click()")
        await shot("raum")
        await ev(tap + "t(r.querySelector('[data-dev=\"switch.heizlufter\"]'))")
        await shot("timer")
        await ev("P._roomView.close(); r.querySelector('.tile[data-room=\"gewachshaus\"]').click()")
        await shot("zeitplan")
        await ev("P._roomView.close(); P._showView('energy')")
        await pg.wait_for_timeout(700)
        await ev("r.querySelector('.view').scrollTop=2000")
        await shot("verbraucher")
        await ev("P._showView('home'); r.querySelector('.tile[data-room=\"esszimmer\"]').click()")
        await ev("P._roomView.openDetail({ kind: 'device', id: 'switch.router' })")
        await shot("geschuetzt", 700)
        await ev("r.querySelector('[data-drestart]').click()")
        await shot("neustart")
        await ev("r.querySelector('[data-drestartgo]').click()")
        await pg.wait_for_timeout(300)
        restart_text = await ev("return r.querySelector('[data-dev=\"switch.router\"] .st').textContent")
        await ev("P._roomView.close(); P._openInfo('health')")
        await shot("hinweise")
        hints = await ev("return r.querySelector('.info').textContent")
        await ev("P._closeInfo(); P._openSettings()")
        await shot("einstellungen")
        await ev("window.__calls.length=0; r.querySelector('[data-tint=\"forest\"]')&&r.querySelector('[data-tint=\"forest\"]').click()")
        await ev("r.querySelector('[data-page=\"energy\"]').click()")
        await ev("r.querySelector('[data-pick=\"gas_entity\"]').click()")
        await shot("auswahl")
        await ev("r.querySelector('[data-pickval=\"sensor.stromzahler\"]').click()")
        await ev("r.querySelector('[data-page=\"devices\"]').click()")
        await shot("geraete")
        await ev("r.querySelector('[data-devopen=\"d_fernseher\"]').click()")
        await shot("geraet")
        await ev("r.querySelector('[data-sbstep=\"standby|1\"]').click()")
        await ev("r.querySelector('.spbody').scrollTop=2000")
        await shot("geraet2")
        await ev("r.querySelector('[data-devseg=\"warn_hours\"] [data-val=\"4\"]').click()")
        await ev("const i=r.querySelector('.ssb .ssearch input'); i.value='strom'; i.dispatchEvent(new Event('input'))")
        await shot("suche")
        patches = await ev("return window.__calls.filter(c=>c[1]==='notanotherdash/settings/patch').map(c=>JSON.stringify(c[2].patch))")
        saves = await ev("return window.__calls.filter(c=>c[1]==='notanotherdash/settings/save').length")
        await ev("r.querySelector('.done').click()")

        await pg.set_viewport_size({"width": 390, "height": 844})
        await shot("handy_uebersicht", 600)
        await ev("P._openSettings()")
        await shot("handy_einstellungen")
        # Auf der Liste schließt „Fertig“ oben rechts die Einstellungen.
        await ev("r.querySelector('[data-sdone]').click()")
        closed = await ev("return !r.querySelector('.settings').classList.contains('open')")
        await ev("P._openSettings()")
        await ev("r.querySelector('[data-page=\"energy\"]').click()")
        await shot("handy_energie")
        await ev("r.querySelector('.done').click(); r.querySelector('.tile[data-room=\"gewachshaus\"]').click()")
        await shot("handy_raum")
        motion = await ev("P._roomView.close(); return r.querySelector('.tile[data-room=\"flur\"]').textContent")
        print(json.dumps({"settings_closed": closed, "restart": restart_text, "hints": hints[:200], "patches": patches, "full_saves": saves, "flur": motion}, ensure_ascii=False, indent=1))
        print("\n".join(errs) or "keine Konsolenfehler")
        await b.close()


asyncio.run(main())
