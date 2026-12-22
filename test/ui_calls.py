"""Real calls between separate accounts in separate browsers: checks that sound and picture really arrive."""
from ui import *
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); b2 = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); b3 = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    A = person(b, 'mira'); B = person(b2, 'jonas', 390, 780, True); C = person(b3, 'keza', 900, 700)
    step('three people sign up', lambda: (signup(A, 'mira', 'Mira Uwase'), signup(B, 'jonas', 'Jonas Habimana'), signup(C, 'keza', 'Keza Ingabire')))
    def chat():
        A.goto(BASE + '/#/u/jonas'); A.click('.prof-btns .btn:has-text("Message")'); A.wait_for_selector('.t-input')
    step('open chat', chat)
    def audio():
        A.click('.t-head [aria-label="Voice call"]'); B.wait_for_selector('.ring-card:has-text("Mira")'); assert 'Ringing' in A.inner_text('.call-t'); shot(B, '20-ringing-phone'); shot(A, '21-calling')
        B.click('[aria-label="Answer"]'); A.wait_for_selector('.call-t span:has-text("0:0")', timeout=15000); B.wait_for_selector('.call-t span:has-text("0:0")', timeout=15000)
        print('       sound level at A %.2f, at B %.2f' % (hearing(A), hearing(B)))
        B.click('[aria-label="Mute microphone"]'); A.wait_for_selector('.ct-n:has-text("Muted")'); time.sleep(.8)
        q = A.evaluate("""async () => { const v = document.querySelector('.ct video'); const c = new AudioContext(); await c.resume(); const a = c.createAnalyser(); c.createMediaStreamSource(v.srcObject).connect(a); const b = new Float32Array(2048); let t = 0; for (let i = 0; i < 25; i++) { await new Promise(r => setTimeout(r, 80)); a.getFloatTimeDomainData(b); if (i > 4) for (const x of b) t = Math.max(t, Math.abs(x)); } return t; }"""); print('       level at A while B is muted: %.4f' % q); assert q < .01
        B.click('[aria-label="Unmute microphone"]'); hearing(A)
    step('voice call: ring, answer, sound both ways, mute is silent, unmute', audio)
    def upgrade():
        B.click('[aria-label="Turn camera on"]'); r = playing(A, '.ct.cam video'); A.click('[aria-label="Turn camera on"]'); r2 = playing(B, '.ct.cam video'); print('       picture at A', r['w'], 'px, at B', r2['w'], 'px'); time.sleep(2.5); shot(A, '22-video-call'); shot(B, '23-video-call-phone')
        A.wait_for_selector('.cq'); print('       quality:', A.get_attribute('.cq', 'title')); assert 'Connected' not in A.inner_text('.call-t')
        B.click('[aria-label="Switch camera"]'); time.sleep(1); playing(A, '.ct.cam video'); B.click('[aria-label="Turn camera off"]'); A.wait_for_selector('.ct:not(.cam) .ct-a')
    step('turn a voice call into a video call, switch and stop the camera', upgrade)
    def small():
        A.click('[aria-label="Make the call small"]'); send(A, 'Writing during the call'); B.click('[aria-label="Make the call small"]'); hearing(B); shot(A, '24-small-call'); A.click('[aria-label="Open the call"]')
    step('keep chatting while the call is small', small)
    def drop():
        old = A.evaluate("performance.now()"); A.context.set_offline(True); A.wait_for_selector('.call-t span:has-text("Reconnecting")', timeout=30000); time.sleep(3); A.context.set_offline(False); A.wait_for_selector('.call-t span:has-text(":")', timeout=30000); hearing(A); hearing(B)
    step('one side loses the server for a while, call goes on', drop)
    def realcut():
        os.system('iptables -I OUTPUT -p udp -j DROP')
        try: A.wait_for_selector('.call-t span:has-text("Reconnecting")', timeout=30000); shot(A, '28-reconnecting'); time.sleep(5)
        finally: os.system('iptables -D OUTPUT -p udp -j DROP')
        t = time.time(); A.wait_for_selector('.call-t span:has-text(":")', timeout=40000); print('       back after %.1fs' % (time.time() - t)); hearing(A); hearing(B)
    step('sound path is really cut for several seconds, call recovers', realcut)
    def end():
        A.click('[aria-label="End call"]'); B.wait_for_selector('.call', state='detached', timeout=8000); A.wait_for_selector('.t-callrow:has-text("Voice call, ")'); print('       history line:', A.inner_text('.t-callrow').replace('\n', ' '))
    step('hang up ends it for both and writes history', end)
    def others():
        A.click('.t-head [aria-label="Video call"]'); B.wait_for_selector('.ring-card:has-text("video")'); B.click('.ring-card [aria-label=Decline]'); A.wait_for_selector('text=Call declined'); A.wait_for_selector('.call', state='detached')
        A.click('.t-head [aria-label="Voice call"]'); B.wait_for_selector('.ring-card'); A.click('[aria-label="End call"]'); B.wait_for_selector('.ring-card', state='detached'); B.goto(BASE + '/#/calls'); B.wait_for_selector('.miss:has-text("Missed")'); shot(B, '25-history')
    step('decline, cancel, missed call in history', others)
    def group():
        A.goto(BASE + '/#/messages'); A.click('[aria-label="New message"]'); A.click('.sheet-i:has-text("New group")'); A.fill('#g-t', 'Lake trip')
        for u in ('jonas', 'keza'): A.fill('.dlg input[type=search]', u); A.click(f'.pickc:has-text("{u}")')
        A.click('text=Create group'); A.wait_for_selector('.t-who:has-text("Lake trip")'); A.click('.t-head [aria-label="Video call"]')
        B.click('[aria-label="Answer with video"]'); playing(A, '.ct.cam video'); C.wait_for_selector('.ring-card:has-text("Lake trip")'); C.click('[aria-label="Answer with video"]')
        for x in (A, B, C): x.wait_for_function("document.querySelectorAll('.ct.cam video').length === 2") if False else [playing(x, f'.ct:nth-child({i}) video', 20000) for i in (1, 2)]
        time.sleep(1); shot(A, '26-group-call'); shot(C, '27-group-call-c')
        C.click('[aria-label="End call"]'); time.sleep(1); assert A.locator('.ct').count() == 1; playing(A, '.ct.cam video'); B.click('[aria-label="End call"]'); A.wait_for_selector('.call', state='detached', timeout=8000)
    step('group video call with three people, all see each other', group)
    def reopen():
        A.goto(BASE + '/#/messages'); A.click('.conv:has-text("Jonas")'); A.click('.t-head [aria-label="Voice call"]'); B.wait_for_selector('.ring-card'); B.reload(); B.wait_for_selector('.ring-card', timeout=9000); B.click('[aria-label="Answer"]'); hearing(A); B.close(); A.wait_for_selector('.call', state='detached', timeout=9000); del S.pages['jonas']
    step('ring survives a page reload; closing the tab ends the call', reopen)
    b.close(); b2.close(); b3.close()
finish()
