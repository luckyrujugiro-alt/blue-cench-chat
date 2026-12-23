"""The cloud set-up seen from two browsers: HTTPS, PostgreSQL, calls through the relay, presence, the public pages and the server page."""
from ui import *
RTC = "(() => { const O = RTCPeerConnection; window.PCS = []; window.RTCPeerConnection = function (...a) { const p = new O(...a); PCS.push(p); return p; }; window.RTCPeerConnection.prototype = O.prototype; Object.setPrototypeOf(window.RTCPeerConnection, O); })()"
PATHS = "async () => { const out = []; for (const p of PCS) { if (p.connectionState !== 'connected') continue; const s = [...(await p.getStats()).values()], t = s.find(x => x.type === 'transport'), c = s.find(x => x.id === t.selectedCandidatePairId), g = (i) => s.find(x => x.id === i); out.push([g(c.localCandidateId).candidateType, g(c.remoteCandidateId).candidateType, c.bytesReceived]); } return out; }"
with sync_playwright() as p:
    b1 = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); b2 = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); A = person(b1, 'lucky', 1500, 900); B = person(b2, 'keza', 390, 844, True)
    for x in (A, B): x.context.add_init_script(RTC); x.reload()
    def legal():
        for k in ('About', 'Privacy', 'Terms', 'Cookies', 'Contact'): B.click(f'.legal >> text={k}'); B.wait_for_selector('main h1'); assert B.evaluate('document.documentElement.scrollWidth <= innerWidth'), k; (shot(B, 'o-privacy') if k == 'Privacy' else None); B.go_back(); B.wait_for_selector('.legal')
        shot(B, 'o-login')
    def founder():
        A.wait_for_selector('.auth'); A.click('text=Create new account') if A.locator('.step').count() == 0 else None; n = lambda: A.click('.step button[type=submit]')
        A.fill('#a-name', 'Lucky'); n(); A.fill('#a-username', 'cench'); A.wait_for_selector('.uchk svg'); n(); A.select_option('#a-m', '5'); A.select_option('#a-d', '17'); A.select_option('#a-y', '2001'); n(); A.fill('#a-password', 'password-1'); shot(A, 'o-setup'); A.locator('.step input:not(#a-password)').last.fill('abc123'); n(); A.wait_for_timeout(600)
        if A.locator('.how-g').count(): A.click('.how-g button >> nth=0'); n()
        A.wait_for_selector('.num-card'); A.click('text=Start chatting'); A.click('text=I saved them'); A.wait_for_selector('.shell'); signup(B, 'keza', 'Keza Uwase')
    def chat():
        A.goto(BASE + '/#/u/keza'); A.click('.prof-btns >> text=Message'); A.wait_for_selector('.t-form'); assert 'Online' in A.inner_text('.t-who'); send(A, 'Hello from far away'); B.goto(BASE + '/#/messages'); B.click('.conv:has-text("Lucky")'); B.wait_for_selector('.bub:has-text("far away")'); A.wait_for_selector('.tick.read')
    def call():
        A.click('.t-head [aria-label="Video call"]'); B.click('[aria-label="Answer with video"], [aria-label="Answer with camera"]', timeout=15000); A.wait_for_selector('.call-t span:has-text("0:0")', timeout=20000); A.wait_for_timeout(2500); r = A.evaluate(PATHS); print('       path', r); assert r and r[0][0] == 'relay' and r[0][1] == 'relay'; x = r[0][2]; A.wait_for_timeout(2500); assert A.evaluate(PATHS)[0][2] > x + 20000; shot(A, 'o-call'); A.click('[aria-label="Hang up"], [aria-label="End call"], [aria-label="Leave call"]'); B.wait_for_selector('.call-t', state='detached')
    def presence():
        B.close(); A.wait_for_selector('.t-who:not(:has-text("Online"))', timeout=80000); print('      ', A.inner_text('.t-who').replace('\n', ', '))
    def server():
        A.goto(BASE + '/#/admin'); A.click('[role=tab]:has-text("Server")'); A.wait_for_selector('.hl:has-text("The call relay is on")'); A.wait_for_selector('.srv-p strong:has-text("ms")'); A.evaluate("(async () => { const c = await fetch('/rpc/convs', { method: 'POST', headers: { 'content-type': 'application/json', 'x-blue-cench': '1' }, body: '{}' }).then(r => r.json()); for (let i = 0; i < 9; i++) await fetch('/rpc/send', { method: 'POST', headers: { 'content-type': 'application/json', 'x-blue-cench': '1' }, body: JSON.stringify({ convId: c.data.items[0].id, text: 'n' + i }) }); })()"); A.wait_for_timeout(9000); A.set_viewport_size({'width': 390, 'height': 844}); A.wait_for_timeout(300); assert A.evaluate('document.documentElement.scrollWidth <= innerWidth'); shot(A, 'o-server-phone'); A.set_viewport_size({'width': 1500, 'height': 900}); A.wait_for_timeout(300); shot(A, 'o-server'); A.click('text=Download a full backup'); A.fill('#bk-p', 'password-1')
        with A.expect_download() as d: A.click('.dlg button:has-text("Download backup")')
        f = d.value; assert f.suggested_filename.endswith('.bcbackup') and open(f.path(), 'rb').read(5) == b'BCBK1'
    for n, f in (('public pages', legal), ('founder signs up with the setup code', founder), ('message and read marks', chat), ('video call through the relay', call), ('goes offline', presence), ('server page and backup', server)): step(n, f)
    finish()
