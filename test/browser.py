import subprocess, sys, json, time
from playwright.sync_api import sync_playwright
project = sys.argv[1]
srv = subprocess.Popen(['node', '-e', "import('./test/server.mjs').then(m=>m.start(8765))"])
time.sleep(1.5)
U = 'http://127.0.0.1:8765/'
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    errors = []
    def device():
        c = b.new_context(viewport={'width': 800, 'height': 1280})
        pg = c.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
        t = time.time(); pg.goto(U); pg.wait_for_function('window.__royo'); return c, pg, time.time() - t
    def wait_sync(pg): pg.evaluate('window.dispatchEvent(new Event("online"))'); time.sleep(4)
    names = 'window.__royo.store.list().map(p=>p.s.project)'
    ca, a, load = device()
    print('page start s', round(load, 2))
    n = a.evaluate('d => { const n = window.__royo.store.restore(d); return n }', json.load(open(project)))
    print('imported', n, a.evaluate(names))
    wait_sync(a)
    cb, d, _ = device(); time.sleep(4)
    print('second device sees', d.evaluate(names))
    pid = a.evaluate('window.__royo.store.list()[0].id')
    edit = '([id, client]) => { const s = window.__royo.store, p = s.get(id); p.s = { ...p.s, client }; s.put(p); return s.flush() }'
    ca.set_offline(True); cb.set_offline(True)
    a.evaluate(edit, [pid, 'edit from A']); d.evaluate(edit, [pid, 'edit from B'])
    a.reload(); a.wait_for_function('window.__royo'); print('A reloads with no internet:', a.evaluate('window.__royo.store.list()[0].s.client'))
    ca.set_offline(False); wait_sync(a); cb.set_offline(False); wait_sync(d); wait_sync(a)
    for label, pg in (('A', a), ('B', d)):
        print(label, pg.evaluate('window.__royo.store.list().map(p=>[p.s.project.slice(-30), p.s.client]).sort()'))
    for tab in ('plan', 'model', 'steel', 'design', 'deliver'):
        a.evaluate('id => window.__royo.open(id)', pid)
        t = a.evaluate('tab => { const t = performance.now(); window.__royo.go(tab); return new Promise(r => requestAnimationFrame(() => setTimeout(() => r(performance.now() - t)))) }', tab)
        print('open', tab, 'ms', round(t))
    print('change one value ms', round(a.evaluate('() => { const t = performance.now(); window.__royo.go("plan"); window.__royo.set({ client: "x" }); return performance.now() - t }')))
    print('estimate ms', round(a.evaluate('() => { window.__royo.set({ eave: 4.6 }); const t = performance.now(); window.__royo.estimate(); return performance.now() - t }')))
    print('errors', errors[:5])
finally:
    srv.kill()
