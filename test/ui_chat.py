from ui import *
import base64, subprocess
os.makedirs('/tmp/f', exist_ok=True)
subprocess.run('cd /tmp/f && [ -f v.mp4 ] || (ffmpeg -loglevel error -y -f lavfi -i testsrc=s=640x360:d=3:r=24 -f lavfi -i sine=440:d=3 -pix_fmt yuv420p v.mp4; ffmpeg -loglevel error -y -f lavfi -i mandelbrot=s=900x600 -frames:v 1 p.jpg; echo hello > notes.txt)', shell=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); b2 = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    A = person(b, 'mira'); 
    def s1():
        shot(A, '01-auth'); signup(A, 'mira', 'Mira Uwase')
    step('sign up, recovery codes shown', s1)
    B = person(b2, 'jonas'); C = person(b, 'keza', 390, 780, True)
    step('two more people sign up, one on a phone', lambda: (signup(B, 'jonas', 'Jonas Habimana'), signup(C, 'keza', 'Keza Ingabire')))
    def s2():
        A.click('.side >> text=Explore'); A.fill('.searchbar input', 'jon'); A.wait_for_selector('.sres .urow:has-text("jonas")'); shot(A, '02-search')
        A.click('.sres .urow:has-text("jonas") .btn'); A.wait_for_selector('.btn:has-text("Following")'); A.click('.sres .urow-main:has-text("jonas")')
        A.click('.prof-btns .btn:has-text("Message")'); A.wait_for_selector('.t-input')
    step('find a person by typing part of the name, follow, open chat', s2)
    def s3():
        send(A, 'Hi *Jonas*, are you _coming_ to the lake? https://example.com/a_b_c'); B.goto(BASE + '/#/messages'); B.click('.conv:has-text("Mira")'); B.wait_for_selector('.bub b:has-text("Jonas")')
        assert B.locator('.bub i:has-text("coming")').count() == 1; assert B.locator('.bub a.lnk').get_attribute('href') == 'https://example.com/a_b_c'
        A.wait_for_selector('.tick.read'); send(B, 'Yes, at 5!'); A.wait_for_selector('.bub.theirs:has-text("Yes, at 5!")')
        B.type('.t-input', 'typ'); A.wait_for_selector('.t-who .typing'); B.fill('.t-input', '')
    step('live messages, formatting, typing, read receipt', s3)
    def s4():
        menu(A, 'Yes, at 5!', 'Reply'); send(A, 'Great'); B.wait_for_selector('.bub-r:has-text("Yes, at 5!")')
        x = bub(B, 'Great'); x.hover(); x.locator('.bub-m').click(); B.click('.qr button >> nth=0'); A.wait_for_selector('.rx:has-text("❤️")')
        menu(A, 'Great', 'Edit'); A.wait_for_selector('.t-quote:has-text("Edit message")'); A.fill('.t-input', 'Great, see you'); A.press('.t-input', 'Enter'); B.wait_for_selector('.bub:has-text("Great, see you"):has-text("edited")')
        b = B.locator('.bub.mine', has_text='Yes, at 5!').first; b.hover(); b.locator('.bub-m').click(); B.click('.sheet-i:has-text("Pin")'); A.wait_for_selector('.t-pin:has-text("Yes, at 5!")')
        send(A, 'oops'); B.wait_for_selector('.bub:has-text("oops")'); menu(A, 'oops', 'Delete'); A.click('text=Unsend for everyone'); B.wait_for_selector('.bub-in.gone')
        A.click('[aria-label="Chat options"]'); A.click('text=Search in chat'); A.fill('.t-find input', 'lake'); A.wait_for_selector('.t-hits button'); A.click('[aria-label="Close search"]')
    step('reply, react, edit, pin, delete for everyone, search', s4)
    def s5():
        A.click('[aria-label="Emoji and text style"]'); A.fill('.emo-top input', 'rocket'); A.click('.emo-l .em >> nth=0'); shot(A, '03-emoji'); A.press('.t-input', 'Enter'); B.wait_for_selector('.jumbo:has-text("🚀")')
        with A.expect_file_chooser() as f: A.click('[aria-label="Attach"]'); A.click('text=Photo or video')
        f.value.set_files(['/tmp/f/p.jpg', '/tmp/f/v.mp4']); B.wait_for_selector('.bub-pic .play', timeout=20000); assert B.locator('.bub-pic').count() == 2
        B.click('.bub-pic >> nth=1'); time.sleep(1.2); t = B.evaluate("document.querySelector('.lb video').currentTime"); assert t > .2, t; B.click('.lb [aria-label=Close]')
        with A.expect_file_chooser() as f: A.click('[aria-label="Attach"]'); A.click('text=File of any size')
        f.value.set_files('/tmp/f/notes.txt'); B.wait_for_selector('.bub-file:has-text("notes.txt")')
        A.click('[aria-label="Attach"]'); A.click('.sheet-i:has-text("Location")'); A.click('.dlg .btn:has-text("Share")'); B.wait_for_selector('.bub-file:has-text("-1.9441")')
    step('emoji, photo, video that plays, document, location', s5)
    def s6():
        A.click('[aria-label="Record a voice note"]'); time.sleep(3.2); shot(A, '04-recording'); A.click('[aria-label="Stop and listen"]'); A.click('.rec .vp-b'); time.sleep(.8)
        assert A.evaluate("document.querySelector('.rec audio').currentTime") > .2; A.click('[aria-label="Send voice note"]')
        B.wait_for_selector('.bub .vp'); B.click('.bub .vp-b'); time.sleep(1.2)
        r = B.evaluate("""async () => { const a = document.querySelector('.bub audio'); const c = new AudioContext(); const buf = await c.decodeAudioData(await (await fetch(a.src)).arrayBuffer()); const d = buf.getChannelData(0); let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); const ct = (await fetch(a.src)).headers.get('content-type'); return { t: a.currentTime, len: buf.duration, loud: m, ct }; }""")
        print('       voice note:', r); assert r['t'] > .3 and r['len'] > 2.4 and r['loud'] > .01; assert re.search('0:0[1-9]', B.inner_text('.bub .vp time'))
        B.click('.bub .vp-r'); assert B.evaluate("document.querySelector('.bub audio').playbackRate") == 1.5
        A.click('[aria-label="Record a voice note"]'); time.sleep(.8); A.click('[aria-label="Cancel recording"]'); A.wait_for_selector('.t-input')
        shot(A, '05-chat'); shot(B, '06-chat-other')
    step('voice note: record, listen, send, play with sound, speed, cancel', s6)
    def s7():
        A.goto(BASE + '/#/messages'); A.click('[aria-label="New message"]'); A.click('.sheet-i:has-text("New group")'); A.fill('#g-t', 'Lake trip'); A.fill('.dlg input[type=search]', 'jonas'); A.click('.pickc:has-text("jonas")'); A.fill('.dlg input[type=search]', 'keza'); A.click('.pickc:has-text("keza")'); A.click('text=Create group'); A.wait_for_selector('.t-who:has-text("3 members")')
        send(A, 'Hello @keza'); C.click('.tabbar [aria-label=Chats]'); C.click('.conv:has-text("Lake trip")'); C.wait_for_selector('.bub:has-text("Hello @keza")'); shot(C, '07-group-phone')
        C.fill('.t-input', 'I bring food'); C.click('.t-form [aria-label=Send]'); B.goto(BASE + '/#/messages'); B.click('.conv:has-text("Lake trip")'); B.wait_for_selector('.bub-n:has-text("Keza")')
        A.click('.t-who'); A.click('.dlg .urow-main:has-text("jonas")'); A.click('text=Make moderator'); A.wait_for_selector('.dlg .chip:has-text("Moderator")'); A.click('summary'); A.select_option('.gi-s select >> nth=0', 'admins'); C.wait_for_selector('.t-blocked:has-text("Only admins")')
        A.click('text=Create invite link'); A.wait_for_selector('.brk'); shot(A, '08-group-info'); A.select_option('.gi-s select >> nth=0', 'all'); C.wait_for_selector('.t-input'); A.click('.dlg [aria-label=Close]')
    step('group: create, mention, phone view, roles, permissions, invite link', s7)
    def s8():
        A.goto(BASE + '/#/messages'); A.click('.conv:has-text("Jonas")'); A.wait_for_selector('.t-input'); time.sleep(.6)
        os.system('kill $(cat /tmp/bc-3111.pid)'); A.wait_for_selector('.t-who:has-text("Waiting for connection")', timeout=30000); send(A, 'sent while offline'); A.wait_for_selector('.bub.temp:has-text("sent while offline")')
        A.wait_for_selector('.conn'); shot(A, '09-offline'); A.reload(); A.wait_for_selector('.bub.temp:has-text("sent while offline")', timeout=15000)  # still there after closing and opening the page
        assert os.system('KEEP=1 test/restart.sh') == 0; A.wait_for_selector('.bub.mine:not(.temp):has-text("sent while offline")', timeout=30000)
        B.goto(BASE + '/#/messages'); B.click('.conv b:has-text("Mira Uwase")'); B.wait_for_selector('.bub:has-text("sent while offline")'); assert B.locator('.bub:has-text("sent while offline")').count() == 1
    step('offline: message waits, then goes out once when the connection is back', s8)
    def s9():
        A.evaluate("localStorage.setItem('bc.theme','system')"); A.reload(); A.wait_for_selector('.t-input'); A.emulate_media(color_scheme='light'); A.wait_for_selector('html[data-theme=light]'); shot(A, '10-light'); A.emulate_media(color_scheme='dark'); A.wait_for_selector('html[data-theme=dark]'); assert A.locator('.t-input').count() == 1
        A.click('[aria-label="Chat options"]'); A.click('text=Wallpaper and colours'); A.click('[aria-label="Wallpaper 3"]'); A.click('[aria-label="Colour #7a4be0"]'); A.click('.dlg [aria-label=Close]'); A.wait_for_selector('.m-thread.w3'); shot(A, '11-look')
    step('theme follows the device without a reload, chat colours', s9)
    def s10():
        A.goto(BASE + '/#/'); A.click('.tbar [aria-label="Create"]'); 
        with A.expect_file_chooser() as f: A.click('.sheet-i:has-text("Post")'); A.click('text=Select from this device')
        f.value.set_files(['/tmp/f/v.mp4', '/tmp/f/p.jpg']); A.fill('#cp-cap', 'At the lake #kigali'); A.click('.cmp-form .btn.primary'); A.wait_for_selector('.post:has-text("At the lake")', timeout=20000); A.click('.vid-p'); time.sleep(.8); assert A.evaluate("document.querySelector('.post video').currentTime") > .2; shot(A, '12-feed')
        A.click('.side >> text=More'); A.click('text=Founder dashboard'); A.wait_for_selector('.stat-c'); shot(A, '13-founder'); A.goto(BASE + '/#/settings'); A.wait_for_selector('.settings'); A.click('text=Run the check'); A.wait_for_selector('.checks li >> nth=3', timeout=15000); A.locator('.checks').scroll_into_view_if_needed(); shot(A, '14-settings')
    step('post with a video, founder dashboard, call check', s10)
    b.close(); b2.close()
finish()
