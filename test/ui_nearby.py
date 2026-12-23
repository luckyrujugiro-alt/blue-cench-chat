from ui import *
import subprocess
SHIM = """(() => { const w = new WebSocket('ws://127.0.0.1:3222'), wait = new Map(), subs = new Set(); let n = 0; const open = new Promise(r => w.onopen = r);
w.onmessage = (e) => { const d = JSON.parse(e.data); if (d.e) return subs.forEach(f => f(d.e)); const p = wait.get(d.id); wait.delete(d.id); d.x ? p[1](new Error(d.x)) : p[0](d.v); };
window.bcNative = { platform: 'windows', call: async (m, a = {}) => { await open; return new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); w.send(JSON.stringify({ id, m, a })); }); }, on: (f) => { subs.add(f); return () => subs.delete(f); } }; })()"""
br = subprocess.Popen(['node', os.path.dirname(os.path.abspath(__file__)) + '/nb-bridge.mjs']); time.sleep(1)
from PIL import Image
Image.effect_noise((1200, 800), 60).convert('RGB').save('/tmp/ph.jpg'); open('/tmp/notes.pdf', 'wb').write(os.urandom(700000))
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS + ['--no-proxy-server'])
    def dev(n, w, h, m):
        c = b.new_context(viewport={'width': w, 'height': h}, permissions=['camera', 'microphone'], is_mobile=m, has_touch=m); c.add_init_script(SHIM); c.add_init_script("localStorage.setItem('bc.perms','1')"); pg = c.new_page(); pg.set_default_timeout(9000); S.pages[n] = pg
        pg.on('pageerror', lambda e: logs.append((n, 'PAGE ERROR ' + (e.stack or str(e))[:500]))); pg.on('console', lambda x: logs.append((n, x.text[:200])) if x.type == 'error' else None); pg.goto('http://127.0.0.1:3222/'); return pg
    A = dev('keza', 1200, 800, False); B = dev('eric', 390, 844, True)
    def meet():
        for pg, n in ((A, 'Keza'), (B, 'Eric')): pg.fill('.nb-x input', n); pg.click('text=Start')
        A.wait_for_selector('.nb-r:has-text("Eric")'); shot(B, 'b-around'); A.click('.nb-r >> text=Ask to chat'); B.click('.nb-r >> text=Accept'); B.wait_for_selector('.t-input'); A.click('.conv:has-text("Eric")')
    def chat():
        send(A, 'Are you at the market?'); B.wait_for_selector('.bub:has-text("market")'); B.fill('.t-input', 'Yes, by the big gate'); B.click('.ibtn.send'); A.wait_for_selector('.bub.theirs:has-text("big gate")'); A.wait_for_selector('.bub.mine .tick.read')
    def media():
        A.set_input_files('.t-form input[type=file]', ['/tmp/ph.jpg', '/tmp/notes.pdf']); B.wait_for_selector('.bub.theirs .bub-pic img'); B.wait_for_selector('.bub-file:has-text("notes.pdf")'); B.click('[aria-label="Record a voice note"]'); B.wait_for_timeout(1800); B.click('[aria-label="Send voice note"]'); A.wait_for_selector('.bub.theirs .vp'); A.wait_for_timeout(400); shot(A, 'b-chat'); shot(B, 'b-chat-phone')
    def react(): bub(A, 'big gate').locator('.bub-in').click(button='right'); A.click('[aria-label="React 👍"]'); B.wait_for_selector('.rx:has-text("👍")')
    def call(kind):
        def f():
            A.click('[aria-label="' + kind + ' call"]'); B.wait_for_selector('.ring-card'); shot(B, 'b-ring'); B.click('[aria-label="Accept"]'); A.wait_for_selector('.call-t span:has-text(":")', timeout=15000)
            if kind == 'Video': playing(A, '.ct video'); playing(B, '.ct video'); shot(B, 'b-video')
            hearing(A); hearing(B); B.click('[aria-label="Hang up"]'); A.wait_for_selector('.call', state='detached')
        return f
    def group():
        A.click('[aria-label="New nearby group"]'); A.fill('#ng-n', 'Market team'); A.click('.pickc'); A.click('text=Create'); A.wait_for_selector('.t-who:has-text("Market team")'); send(A, 'Bring the bags'); A.set_input_files('.t-form input[type=file]', '/tmp/ph.jpg'); B.click('[aria-label="Back to nearby"]'); B.click('.conv:has-text("Market team")'); B.wait_for_selector('.bub-n:has-text("Keza")'); B.wait_for_selector('.bub-pic img'); shot(B, 'b-group')
    def games():
        A.click('.conv:has-text("Eric")'); B.click('[aria-label="Back to nearby"]'); B.click('.conv:has-text("Keza")'); att = lambda pg, t: (pg.click('.t-form [aria-label="Attach"], [aria-label="Attach"]'), pg.click('.sheet-i:has-text("Poll, list")'), pg.click(f'.tog:has-text("{t}")'))
        att(A, 'Tic-tac-toe'); B.wait_for_selector('.brd.xo')
        for pg, i in ((A, 1), (B, 4), (A, 2), (B, 5), (A, 3)): pg.wait_for_selector('text=Your turn'); pg.click(f'.brd.xo button:nth-child({i})')
        B.wait_for_selector('text=Keza wins'); A.wait_for_selector('text=You win'); att(B, 'Poll'); B.fill('#cd-q', 'Go now?'); B.fill('[aria-label="Answer 1"]', 'Yes'); B.fill('[aria-label="Answer 2"]', 'No'); B.click('.dlg button:text-is("Send")'); A.click('.crd-o:has-text("Yes")'); B.wait_for_selector('.crd-o:has-text("Yes") em:text-is("1")'); att(A, 'Dice'); A.click('.dlg button:text-is("Roll")'); B.wait_for_selector('.die'); a, c = (pg.locator('.dices').last.inner_html() for pg in (A, B)); assert a == c; shot(B, 'b-games')
    def sos():
        A.click('[aria-label="Offline tools"]'); shot(A, 'b-tools'); A.click('text=Call for help nearby'); A.click('.dlg-act >> text=Call for help'); B.wait_for_selector('.sos-d:has-text("Keza calls for help")', timeout=20000); shot(B, 'b-sos'); B.click('.sos-d >> text=Open the room'); B.wait_for_selector('.is-sos:has-text("I need help")'); B.click('[aria-label="Back to nearby"]'); B.click('.conv:has-text("Keza")')
        A.click('[aria-label="Offline tools"]'); A.fill('[aria-label="Words to show very big"], [aria-label="Big text"]', 'TAXI'); A.click('text=Show >> nth=-1'); A.wait_for_selector('.bigt'); A.click('.bigt'); A.keyboard.press('Escape'); A.wait_for_timeout(300); B.click('[aria-label="Back to nearby"]'); B.click('.tabbar >> text=Settings'); B.click('.st-look:has-text("Rainy")'); assert B.evaluate("document.documentElement.dataset.scene") == 'rain'; assert B.evaluate('document.documentElement.scrollWidth <= innerWidth'); shot(B, 'b-studio'); B.click('.tabbar >> text=Nearby'); B.click('.conv:has-text("Keza")')
    def code():
        A.click('.conv:has-text("Eric")'); A.click('[aria-label="Chat options"]'); A.click('text=Safety code'); x = A.inner_text('.nb-code'); A.keyboard.press('Escape'); B.click('[aria-label="Back to nearby"]'); B.click('.conv:has-text("Keza")'); B.click('[aria-label="Chat options"]'); B.click('text=Safety code'); assert B.inner_text('.nb-code') == x; B.click('.dlg-h [aria-label=Close]')
    def restart():
        B.reload(); A.wait_for_selector('.t-who:has-text("Out of range")'); send(A, 'Written while apart'); B.wait_for_selector('.conv:has-text("Keza")'); B.click('.conv:has-text("Keza")'); B.wait_for_selector('.bub:has-text("Written while apart")', timeout=15000); assert B.locator('.bub:has-text("Are you at the market")').count() == 1
        for pg in (A, B): assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth')
        B.click('[aria-label="Back to nearby"]'); shot(B, 'b-list'); B.click('.tabbar >> text=Online'); shot(B, 'b-online')
    for n, f in (('find each other and agree', meet), ('messages both ways, read ticks', chat), ('photo, file, voice note', media), ('reaction', react), ('voice call without a server', call('Voice')), ('video call without a server', call('Video')), ('encrypted group with a photo', group), ('games, polls and dice with no server', games), ('call for help, big text, studio offline', sos), ('safety codes match', code), ('restart, and a message written while apart', restart)):
        if not only or n in only: step(n, f)
    finish()
finally: br.terminate()
