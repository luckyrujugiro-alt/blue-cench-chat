"""The offline screen as the iPhone app shows it, with the iPhone's real network code behind it, chatting with a computer."""
from ui import *
import subprocess
D = os.path.dirname(os.path.abspath(__file__)); subprocess.check_call(['cc', '-O1', '-o', '/tmp/nethost', D + '/nethost.c', D + '/../ios/net.c', '-lpthread'])
br = subprocess.Popen(['node', D + '/nb-bridge.mjs']); time.sleep(1); exec(open(D + '/ui_nearby.py').read().split('br = ')[0].split('import subprocess\n')[1])
IOS = """(() => { const w = new WebSocket('ws://127.0.0.1:3222/ios'), open = new Promise(r => w.onopen = r); w.onmessage = (e) => { const d = JSON.parse(e.data); d.r ? bcnReply(d.r, d.v !== 0, d.v || 'That device did not answer.') : bcnEvent(d); };
window.webkit = { messageHandlers: { bc: { postMessage: async ({ id, m, a }) => { await open; if (m === 'perms') return bcnReply(id, true, { bluetooth: 'granted', notifications: 'prompt' }); if (m === 'ask' || m === 'notify') return bcnReply(id, true, true); w.send(m === 'start' ? `${id} start` : m === 'send' ? `${id} send ${a.conn} ${a.data}` : `${id} ${m} ${a.data || a.addr || a.conn || ''}`); } } } }; })()"""
try:
  with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS + ['--no-proxy-server'])
    def dev(n, shim, **k):
        c = b.new_context(permissions=['camera', 'microphone'], **k); c.add_init_script(shim); c.add_init_script("localStorage.setItem('bc.perms','1')"); pg = c.new_page(); pg.set_default_timeout(15000); S.pages[n] = pg
        pg.on('pageerror', lambda e: logs.append((n, 'PAGE ERROR ' + (e.stack or str(e))[:500]))); pg.goto('http://127.0.0.1:3222/'); return pg
    A = dev('laptop', SHIM, viewport={'width': 1200, 'height': 800}); B = dev('iphone', IOS, viewport={'width': 393, 'height': 852}, is_mobile=True, has_touch=True)
    def meet():
        for pg, n in ((A, 'Laptop'), (B, 'iPhone')): pg.fill('.nb-x input', n); pg.click('text=Start')
        A.wait_for_selector('.nb-r:has-text("iPhone")', timeout=30000); A.click('.nb-r >> text=Ask to chat'); B.click('.nb-r >> text=Accept'); A.click('.conv:has-text("iPhone")')
    def chat(): B.fill('.t-input', 'Hello from the iPhone'); B.click('.ibtn.send'); A.wait_for_selector('.bub:has-text("Hello from the iPhone")'); send(A, 'Hello from the laptop'); B.wait_for_selector('.bub:has-text("Hello from the laptop")'); shot(B, 'i-chat')
    def call(): B.click('[aria-label="Video call"]'); A.click('[aria-label="Accept"]'); playing(B, '.ct video'); hearing(A); B.click('[aria-label="Hang up"]')
    def setup(): B.click('[aria-label="Back to nearby"]'); B.click('.tabbar >> text=Settings'); B.wait_for_selector('.perms li:has-text("Devices nearby") .ok'); assert 'Allow' in B.inner_text('.perms li:has-text("Notifications")'); shot(B, 'i-setup')
    for n, f in (('iPhone and laptop find each other', meet), ('messages', chat), ('video call', call), ('permissions screen', setup)): step(n, f)
    finish()
finally: br.terminate()
