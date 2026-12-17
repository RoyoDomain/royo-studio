import subprocess, sys, json, time
from playwright.sync_api import sync_playwright
srv = subprocess.Popen(['node', '-e', "import('./test/server.mjs').then(m=>m.start(8766))"]); time.sleep(1.5)
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    for w, h in ((1366, 768), (1920, 1080)):
        pg = b.new_page(viewport={'width': w, 'height': h}); errors = []; pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto('http://127.0.0.1:8766/'); pg.wait_for_function('window.__royo')
        pg.screenshot(path=f'/tmp/{w}_home.png')
        pg.evaluate('d => { window.__royo.store.restore(d); window.__royo.open(window.__royo.store.list()[0].id) }', json.load(open(sys.argv[1])))
        for tab in ('plan', 'model', 'design'):
            pg.evaluate('t => window.__royo.go(t)', tab); time.sleep(7 if tab == 'model' else 1.5)
            if tab != 'design':
                before = pg.screenshot(); pg.mouse.move(w*.4, h*.5); pg.mouse.wheel(0, -500); time.sleep(1.5); print(w, tab, 'wheel zoom works:', before != pg.screenshot())
                before = pg.screenshot(); pg.mouse.down(); pg.mouse.move(w*.5, h*.55, steps=8); pg.mouse.up(); time.sleep(1.5); print(w, tab, 'mouse drag works:', before != pg.screenshot())
            pg.screenshot(path=f'/tmp/{w}_{tab}.png')
        print(w, 'errors', errors[:3])
finally: srv.kill()
