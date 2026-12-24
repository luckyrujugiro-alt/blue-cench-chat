"""Version 4 features: numbers, ticks and gifts live, songs, camera, groups from many people, look, large files."""
from ui import *
import http.server, threading, json, wave, math, struct, hashlib
w = wave.open('/tmp/song.wav', 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000); w.writeframes(b''.join(struct.pack('<h', int(9000 * math.sin(i / 6))) for i in range(8000 * 30))); w.close()
class M(http.server.BaseHTTPRequestHandler): # stands in for the song catalogue, which this machine cannot reach
    def do_GET(self):
        if self.path.startswith('/search'): b = json.dumps({'results': [{'trackName': 'Test tune', 'artistName': 'Nobody', 'previewUrl': 'http://127.0.0.1:3199/a.wav', 'trackViewUrl': 'http://127.0.0.1:3199/x'}]}).encode(); t = 'application/json'
        else: b = open('/tmp/song.wav', 'rb').read(); t = 'audio/wav'
        self.send_response(200); self.send_header('content-type', t); self.send_header('content-length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def log_message(self, *a): pass
class Srv(http.server.ThreadingHTTPServer): allow_reuse_address = True; daemon_threads = True
threading.Thread(target=Srv(('127.0.0.1', 3199), M).serve_forever, daemon=True).start()
def go(pg, h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(450)
def wide(pg): r = pg.evaluate("[document.documentElement.scrollWidth, innerWidth]"); assert r[0] <= r[1], f'wider than the screen: {r} {pg.url}'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); A = person(b, 'lucky', 1672, 941); B = person(b, 'keza', 390, 844, True); C = person(b, 'eric')
    def join():
        signup(A, 'cench', 'Lucky'); B.reload(); C.reload(); signup(B, 'keza', 'Keza Uwase', found='Lucky'); signup(C, 'eric', 'Eric Mugisha'); assert A.locator('.side-me .vbadge.gold').count() == 1; go(A, '#/admin'); A.wait_for_selector('.src:has-text("You told them")'); A.wait_for_selector('.ad-f:has-text("Eric")')
    def dial():
        go(B, '#/calls'); num = re.sub(r'\D', '', B.inner_text('.dial-me b')); go(A, '#/calls')
        for d in num: A.click(f'.dial-k button:text-is("{d}")')
        A.wait_for_selector('.dial-u:has-text("Keza")'); shot(A, 'c-dial'); A.click('.dial [aria-label="Voice call"]'); B.click('[aria-label="Answer"]'); hearing(B); shot(B, 'c-call-phone'); shot(A, 'c-call'); A.click('[aria-label="End call"]'); B.wait_for_selector('.call-end', state='detached', timeout=9000); go(A, '#/calls'); A.fill('.dial-n', num); A.click('.dial [aria-label="Message"]'); A.wait_for_selector('.t-who:has-text("Keza")')
    def tick():
        go(A, '#/u/keza'); A.click('.prof-btns >> text=Message'); A.wait_for_selector('.t-form'); A.click('[aria-label="Send a gift"]'); A.click('.gifts button:has-text("Blue tick")'); A.click('.dlg-f .btn'); go(B, '#/u/keza'); B.wait_for_selector('.prof-un .vbadge'); shot(B, 'c-prof-phone'); wide(B)
    def typing():
        go(B, '#/messages'); B.click('.conv:has-text("Lucky")'); B.fill('.t-input', 'he'); A.wait_for_selector('.typ .av'); shot(A, 'c-typing'); A.fill('.t-input', 'yes'); B.wait_for_selector('.typ .av'); shot(B, 'c-chat-phone'); wide(B); B.fill('.t-input', ''); A.fill('.t-input', '')
    def camera():
        B.click('.t-form [aria-label="Camera"]'); B.wait_for_timeout(900); B.click('.shut'); B.click('.cam footer .primary'); A.wait_for_selector('.bub.theirs .bub-pic img')
        A.click('.t-form [aria-label="Camera"]'); A.wait_for_timeout(900); A.click('[aria-label="Record video"]'); A.wait_for_timeout(2200); shot(A, 'c-cam'); A.click('[aria-label="Stop recording"]'); A.click('.cam footer .primary', timeout=20000); B.wait_for_selector('.bub.theirs [aria-label="Play video"]', timeout=20000)
    def many():
        A.click('[aria-label="New message"]'); 
        for n in ('keza', 'eric'): A.fill('.dlg input[type=search]', n); A.click(f'.pick:has-text("{n}")')
        A.click('text=Start a group with 2 people'); A.wait_for_selector('.t-who:has-text("Lucky, Keza, Eric")'); send(A, 'Hello both'); go(C, '#/groups'); C.wait_for_selector('.conv:has-text("Hello both")')
    def songs():
        A.click('.tbar [aria-label="Create"]'); A.click('.sheet-i:has-text("Post")'); A.fill('.say-t', 'With a song'); A.click('.bgdot.g10'); A.click('text=Add a song'); A.fill('.dlg input[type=search]', 'test'); A.click('.pick:has-text("Test tune")'); A.locator('#tr-s').fill('7'); shot(A, 'c-trim'); A.click('text=Use this part'); A.click('text=Share text post'); A.wait_for_selector('.post .song:has-text("Test tune")'); A.click('.post .song button'); A.wait_for_selector('.song.on'); A.click('.post .song button'); shot(A, 'c-post')
        A.click('.tbar [aria-label="Create"]'); A.click('.sheet-i:has-text("Story")'); A.fill('.sd-s textarea', 'Mine'); A.click('.sd-m button:has-text("Song")'); A.click('text=Choose a song'); A.click('[role=tab]:has-text("This device")'); A.locator('.dlg input[accept="audio/*"]').set_input_files('/tmp/song.wav'); A.wait_for_selector('.trim'); A.wait_for_timeout(400); A.click('text=Use this part'); A.wait_for_selector('.sd .song'); A.click('.sd-go'); A.wait_for_selector('.sd', state='detached')
    def look():
        go(A, '#/studio'); A.click('.font-r button:has-text("Orbitron")'); assert 'orbitron' in A.evaluate("getComputedStyle(document.body).fontFamily").lower(); shot(A, 'c-font'); A.click('.font-r button:has-text("Standard")'); go(A, '#/settings'); A.click('text=Use an emoji'); A.click('.faces button >> nth=1'); A.click('text=Use this picture'); A.wait_for_selector('.side-me .av-em')
        B.emulate_media(color_scheme='light'); B.evaluate("localStorage.setItem('bc.theme','light')"); go(B, '#/messages'); B.reload(); B.wait_for_selector('.convs'); shot(B, 'c-list-light'); A.evaluate("localStorage.setItem('bc.theme','light')"); go(A, '#/messages'); A.reload(); A.click('.conv:has-text("Keza Uwase")'); A.wait_for_selector('.t-input'); A.wait_for_timeout(500); shot(A, 'c-light'); A.evaluate("localStorage.setItem('bc.theme','dark')"); A.reload()
    def pro():
        go(A, '#/admin'); A.click('[role=tab]:text-is("Pro")'); A.check('.switch'); A.fill('input[type=number]', '2000'); A.fill('#pr-h', 'Mobile money, name Lucky'); A.click('.form >> text=Save'); go(C, '#/pro'); C.click('.plan:has-text("1 month")'); C.fill('.card input.fld', 'Eric M'); shot(C, 'c-pro'); C.click('text=I have paid'); C.wait_for_selector('text=Your payment is being checked'); A.click('text=It arrived'); A.click('.dlg >> text=Yes, it arrived'); C.wait_for_selector('.pro-c:has-text("Active")'); go(A, '#/admin'); A.click('[role=tab]:has-text("Overview")'); A.wait_for_selector('.ad-hero.gold:has-text("2,000 RWF")'); shot(A, 'c-admin')
    def big():
        open('/tmp/big.zip', 'wb').write(os.urandom(1 << 20) * 210); go(A, '#/messages'); A.click('.conv:has-text("Keza Uwase")'); A.wait_for_selector('.t-form'); C.wait_for_timeout(100); go(C, '#/u/cench'); C.click('.prof-btns >> text=Message'); C.wait_for_selector('.t-form'); C.evaluate('delete window.showSaveFilePicker'); send(C, 'send it'); A.click('.conv:has-text("Eric Mugisha")'); A.wait_for_selector('.bub:has-text("send it")'); A.set_input_files('.t-comp input[type=file]', '/tmp/big.zip'); C.wait_for_selector('.dropc:has-text("big.zip")')
        with C.expect_download(timeout=60000) as d: C.click('.dropc .btn.primary')
        assert hashlib.md5(open(d.value.path(), 'rb').read()).digest() == hashlib.md5(open('/tmp/big.zip', 'rb').read()).digest(); A.wait_for_selector('.dropc:has-text("Received")')
    for n, f in (('sign up in steps, golden tick, dashboard shows where people came from', join), ('dial a Cench number and talk', dial), ('gift the blue tick, it shows at once', tick), ('typing shows the face', typing), ('camera photo and video', camera), ('two or more people become a group', many), ('songs from the catalogue and from the device', songs), ('fonts, emoji picture, light theme', look), ('Pro: ask, confirm, active, income', pro), ('210 MB file straight between two people', big)):
        if not only or n in only: step(n, f)
    finish()
