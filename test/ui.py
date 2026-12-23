"""Browser tests with separate accounts in separate browser profiles. Chrome uses its built-in test camera and microphone."""
import sys, time, re, os
from playwright.sync_api import sync_playwright
BASE = os.environ.get('BASE', 'http://127.0.0.1:3111'); SH = '/tmp/shots'; os.makedirs(SH, exist_ok=True)
ARGS = ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required']
only = sys.argv[1:]; fails = []; logs = []
class S:
    pages = {}
def shot(pg, n): pg.screenshot(path=f'{SH}/{n}.png')
def step(name, fn):
    t = time.time()
    try: fn(); print(f'ok    {name}  ({time.time()-t:.1f}s)', flush=True)
    except Exception as e:
        fails.append(name); print('FAIL ', name, '->', str(e).replace('Call log','')[:420], flush=True)
        for n, pg in S.pages.items():
            try: shot(pg, 'FAIL-' + re.sub(r'\W+', '-', name) + '-' + n)
            except Exception: pass
def person(b, n, w=1280, hgt=820, mobile=False, perms=False, **k):
    if BASE.startswith('https'): k['ignore_https_errors'] = True
    c = b.new_context(viewport={'width': w, 'height': hgt}, permissions=['camera', 'microphone', 'geolocation', 'clipboard-read', 'clipboard-write'], geolocation={'latitude': -1.9441, 'longitude': 30.0619}, has_touch=mobile, is_mobile=mobile, **k)
    c.add_init_script("try{localStorage.getItem('bc.start')||localStorage.setItem('bc.start','home');localStorage.getItem('bc.festive')||localStorage.setItem('bc.festive','off')}catch{}")
    if not perms: c.add_init_script("try{localStorage.setItem('bc.perms','1')}catch{}")
    pg = c.new_page(); pg.set_default_timeout(9000); S.pages[n] = pg
    pg.on('console', lambda m: logs.append((n, m.text[:240])) if m.type == 'error' and 'accounts.google' not in m.text else None)
    pg.on('pageerror', lambda e: logs.append((n, 'PAGE ERROR ' + (e.stack or str(e))[:500])))
    pg.goto(BASE); return pg
def signup(pg, u, name, found='A friend'):
    """Goes through the sign-up steps like a person."""
    pg.wait_for_selector('.auth')
    if pg.locator('.step').count() == 0: pg.click('text=Create new account')
    nxt = lambda: pg.click('.step button[type=submit]')
    pg.fill('#a-name', name); nxt(); pg.fill('#a-username', u); pg.wait_for_selector('.uchk svg'); nxt()
    pg.select_option('#a-m', '5'); pg.select_option('#a-d', '17'); pg.select_option('#a-y', '2001'); nxt(); pg.fill('#a-password', 'password-1'); nxt()
    pg.wait_for_selector('.how-g, .num-card')
    if pg.locator('.how-g').count(): pg.click(f'.how-g button:has-text("{found}")'); nxt()
    pg.wait_for_selector('.num-card')
    if pg.locator('.wel-o input').count(): pg.locator('.wel-o input').uncheck()
    pg.click('text=Start chatting'); pg.click('text=I saved them'); pg.wait_for_selector('.shell')
def send(pg, t): pg.fill('.t-input', t); pg.press('.t-input', 'Enter')
def bub(pg, t): return pg.locator('.bub', has_text=t).last
def menu(pg, t, item):
    b = bub(pg, t); b.hover(); b.locator('.bub-m').click(); pg.click(f'.sheet-i:has-text("{item}")')
def playing(pg, sel, ms=12000):
    """The remote video really moves: its clock advances and the picture is not black."""
    end = time.time() + ms / 1000
    while time.time() < end:
        r = pg.evaluate("""async (sel) => { const v = document.querySelector(sel); if (!v || !v.videoWidth) return null; const t = v.currentTime; await new Promise(r => setTimeout(r, 400)); const c = document.createElement('canvas'); c.width = 32; c.height = 24; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 32, 24); const d = x.getImageData(0, 0, 32, 24).data; let m = 0; for (let i = 0; i < d.length; i += 4) m = Math.max(m, d[i], d[i+1], d[i+2]); return { adv: v.currentTime - t, max: m, w: v.videoWidth }; }""", sel)
        if r and r['adv'] > .1 and r['max'] > 40: return r
        time.sleep(.3)
    raise AssertionError(f'video is not playing in {sel}: {r}')
def hearing(pg, ms=9000):
    pg.wait_for_selector('.call-t span:has-text(":")', timeout=20000)
    """Measures the sound arriving from the other side."""
    r = pg.evaluate("""async (ms) => { const v = document.querySelector('.ct video'); const s = v && v.srcObject; if (!s || !s.getAudioTracks().length) return -1; const c = new AudioContext(); await c.resume(); const a = c.createAnalyser(); a.fftSize = 2048; c.createMediaStreamSource(s).connect(a); const b = new Float32Array(2048); let top = 0; const t = Date.now(); while (Date.now() - t < ms && top < .02) { await new Promise(r => setTimeout(r, 60)); a.getFloatTimeDomainData(b); for (const x of b) top = Math.max(top, Math.abs(x)); } c.close(); return top; }""", ms)
    assert r >= .02, f'no sound arrived ({r})'; return r
def cut(sec):
    """Really blocks all UDP on this machine for a while, like a phone that loses its network."""
    os.system('iptables -I OUTPUT -p udp -j DROP'); time.sleep(sec); os.system('iptables -D OUTPUT -p udp -j DROP')
def finish():
    real = [l for l in logs if 'Failed to load resource' not in l[1] and 'ERR_CONNECTION_REFUSED' not in l[1]]
    print(f'--- page errors: {len(real)}'); [print('  ', l) for l in real[:12]]; print('FAILED:', fails or 'none'); sys.exit(1 if fails or real else 0)
