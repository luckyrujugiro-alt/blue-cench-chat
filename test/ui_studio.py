"""Version 4.1: the old logo, design studio, cards and games, effects, one look, later, lock, tools."""
from ui import *
from PIL import Image
Image.effect_noise((900, 600), 70).convert('RGB').save('/tmp/ph1.jpg')
def go(pg, h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(450)
def wide(pg): r = pg.evaluate("[document.documentElement.scrollWidth, innerWidth]"); assert r[0] <= r[1], f'wider than the screen: {r} {pg.url}'
def attach(pg, t): pg.click('[aria-label="Attach"]'); pg.click(f'.sheet-i:has-text("{t}")')
def together(pg, t): attach(pg, 'Poll, list'); pg.click(f'.tog:has-text("{t}")')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); A = person(b, 'lucky', 1500, 900); B = person(b, 'keza', 390, 844, True)
    def join():
        signup(A, 'cench', 'Lucky'); B.reload(); signup(B, 'keza', 'Keza Uwase'); assert A.locator('.brand-c .mark path').count() == 2; go(A, '#/u/keza'); A.click('.prof-btns >> text=Message'); A.wait_for_selector('.t-form'); send(A, 'Hello Keza'); go(B, '#/messages'); B.click('.conv:has-text("Lucky")'); B.wait_for_selector('.bub:has-text("Hello Keza")')
    def studio():
        go(A, '#/studio'); shot(A, 's-studio'); n = A.locator('.st-look').count(); assert n == 14
        for i in range(n): A.locator('.st-look').nth(i).click(); A.wait_for_timeout(120); assert A.locator('.st-look').nth(i).get_attribute('aria-pressed') == 'true', i
        A.click('.st-look:has-text("Kigali")'); code = A.inner_text('.st-code code'); A.wait_for_timeout(300); shot(A, 's-kigali'); A.click('text=Reset'); A.fill('[aria-label="Look code"]', code); A.click('text=Use this look'); assert A.evaluate("document.documentElement.dataset.scene") == 'hills'
        A.click('text=Surprise me'); A.click('text=Undo'); assert A.evaluate("document.documentElement.dataset.scene") == 'hills'; A.click('.faces2 [aria-label="Gold"]'); A.wait_for_selector('.st-me .fr-gold'); A.click('.names button:has-text("Sunset")'); A.click('.st-mood .btn'); A.locator('.dlg .em-g button, .dlg .emo button, .dlg [class*=em] button').nth(12).click(); A.wait_for_selector('.st-me .mood')
        A.reload(); A.wait_for_selector('.shell'); assert A.evaluate("document.documentElement.dataset.scene") == 'hills'; go(A, '#/messages'); A.click('.conv:has-text("Keza")'); A.wait_for_selector('.t-form'); shot(A, 's-chat-kigali'); go(A, '#/u/cench'); shot(A, 's-profile')
        go(B, '#/studio'); wide(B); shot(B, 's-phone'); B.click('.st-look:has-text("Candy")'); go(B, '#/messages'); B.click('.conv:has-text("Lucky")'); B.wait_for_selector('.t-who .nm-sunset'); assert B.locator('.t-head .fr-gold').count() == 1; shot(B, 's-chat-candy'); wide(B)
        go(A, '#/messages'); A.click('.conv:has-text("Keza")'); A.wait_for_selector('.t-form')
    def cards():
        together(A, 'Poll'); A.fill('#cd-q', 'Where do we meet?'); A.fill('[aria-label="Answer 1"]', 'Market'); A.fill('[aria-label="Answer 2"]', 'School'); A.click('.dlg button:text-is("Send")'); B.click('.crd-o:has-text("School")'); A.wait_for_selector('.crd-o:has-text("School") em:text-is("1")'); A.click('.crd-o:has-text("Market")'); B.wait_for_selector('text=2 people voted')
        B.fill('.t-input', '/xo'); B.click('.ats button:has-text("/xo")'); A.wait_for_selector('.brd.xo'); 
        for pg, i in ((B, 1), (A, 4), (B, 2), (A, 5), (B, 3)): pg.wait_for_selector('text=Your turn'); pg.click(f'.brd.xo button:nth-child({i})')
        A.wait_for_selector('text=Keza Uwase wins'); B.wait_for_selector('text=You win'); shot(B, 's-cards'); wide(B); send(A, '/dice'); B.wait_for_selector('.die'); send(A, '/pick tea, juice'); B.wait_for_selector('.crd-w')
        together(A, 'Event'); A.fill('#cd-q', 'Match'); A.fill('#cd-p', 'Stadium'); A.click('.dlg button:text-is("Send")'); B.click('.crd-r button:has-text("Going") >> nth=0'); A.wait_for_selector('.crd-r button:has-text("Going 1")'); send(A, '/four'); A.wait_for_selector('.brd.four'); A.click('.brd.four button:nth-child(3)'); B.wait_for_selector('.brd.four .p1'); shot(A, 's-cards-wide')
    def effects():
        A.fill('.t-input', 'Party'); A.click('[aria-label="Effects and send later"]'); A.click('.tog:has-text("Confetti")'); B.wait_for_selector('.mfx canvas'); A.fill('.t-input', 'A secret'); A.click('[aria-label="Effects and send later"]'); A.click('.tog:has-text("Hidden")'); B.wait_for_selector('.ink'); B.click('.ink'); B.wait_for_selector('.ink.on')
        A.fill('.t-input', '12*(3+4)='); A.wait_for_selector('.calc:has-text("84")'); A.click('.calc'); assert A.input_value('.t-input') == '12*(3+4)= 84'; A.fill('.t-input', '')
        bub(A, 'Party').locator('.bub-in').dblclick(); B.wait_for_selector('.rx:has-text("❤️")')
    def once():
        attach(A, 'for one look'); A.set_input_files('.t-form input[type=file]', '/tmp/ph1.jpg'); B.wait_for_selector('button.once'); B.click('button.once'); B.wait_for_selector('.lb img'); A.wait_for_selector('.once:has-text("Opened")'); B.click('.lb [aria-label="Close"]'); B.wait_for_selector('.once.off:has-text("Opened")')
        attach(A, 'Drawing'); q = A.locator('.skt').bounding_box(); A.mouse.move(q['x'] + 60, q['y'] + 60); A.mouse.down(); A.mouse.move(q['x'] + 150, q['y'] + 190, steps=6); A.mouse.up(); shot(A, 's-draw'); A.click('text=Send drawing'); B.wait_for_selector('.bub.theirs .bub-pic img')
    def kept():
        menu(A, 'Hello Keza', 'Save message'); menu(A, 'Hello Keza', 'Remind me'); A.click('text=In 1 hour'); A.fill('.t-input', 'Good morning'); A.click('[aria-label="Effects and send later"]'); A.click('.sheet-i:has-text("Send later")'); A.click('text=In a week'); go(A, '#/kept'); A.wait_for_selector('.kept-t:has-text("Hello Keza")'); A.click('text=Planned and reminders'); A.wait_for_selector('.urow:has-text("Good morning")'); shot(A, 's-kept'); A.locator('.urow:has-text("Good morning") >> text=Cancel').click(); A.wait_for_selector('.urow:has-text("Good morning")', state='detached'); A.click('text=Saved messages'); A.click('.kept-t'); A.wait_for_selector('.bub.hot')
    def timer():
        A.click('[aria-label="Chat options"]'); A.click('.sheet-i:has-text("Disappearing")'); A.click('text=After 1 hour'); A.wait_for_selector('.t-sys:has-text("1 hour")'); B.wait_for_selector('.tmr'); A.click('[aria-label="Chat options"]'); A.click('.sheet-i:has-text("in numbers")'); A.wait_for_selector('.cst-h'); shot(A, 's-stats'); A.keyboard.press('Escape'); A.click('[aria-label="Chat options"]')
        with A.expect_download() as d: A.click('.sheet-i:has-text("text file")')
        assert 'Hello Keza' in open(d.value.path(), encoding='utf-8-sig').read()
    def swipe(): # a real finger, through the browser's own touch input
        q = bub(B, 'Hello Keza').locator('.bub-in'); q.scroll_into_view_if_needed(); x = q.bounding_box(); c = B.context.new_cdp_session(B); y = x['y'] + 15; t = lambda k, dx: c.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [] if k == 'touchEnd' else [{'x': x['x'] + 20 + dx, 'y': y}]})
        t('touchStart', 0); [t('touchMove', i) for i in range(0, 100, 10)]; t('touchEnd', 0); B.wait_for_selector('.t-quote:has-text("Reply to Lucky")')
    def lock():
        go(A, '#/settings'); shot(A, 's-settings'); A.click('text=Lock the app with a code'); A.fill('#lk-a', '2580'); A.fill('#lk-b', '2580'); A.click('.dlg >> text=Turn on'); A.wait_for_selector('.dlg', state='detached'); A.reload(); A.wait_for_selector('.lkscr'); shot(A, 's-lock'); assert not A.locator('.shell').is_visible(); A.fill('.lkscr input', '1111'); A.click('.lkscr .btn'); A.wait_for_selector('text=not right'); A.fill('.lkscr input', '2580'); A.click('.lkscr .btn'); A.wait_for_selector('.lkscr', state='detached'); assert '2580' not in A.evaluate("localStorage.getItem('bc.lock')")
        with A.expect_download() as d: A.click('text=Download my data')
        assert '"cench"' in open(d.value.path(), encoding='utf-8').read(); A.keyboard.press('Control+/'); A.wait_for_selector('.keys'); A.keyboard.press('Escape'); A.click('text=Change or turn off the lock'); A.click('.dlg button:text-is("Turn off")'); assert not A.evaluate("localStorage.getItem('bc.lock')")
    def idea():
        go(B, '#/'); B.evaluate("0"); go(B, '#/settings'); B.wait_for_timeout(200); B.locator('[aria-label="More"], .tbar [aria-label="Menu"], [aria-label="Menu"]').first.click(); B.click('.sheet-i:has-text("Send an idea")'); B.fill('.dlg textarea', 'Please add chess'); B.click('.dlg >> text=Send idea'); go(A, '#/admin'); A.locator('[role=tab]:has-text("Report")').click(); A.wait_for_selector('.rep:has-text("Please add chess")'); shot(A, 's-ideas')
    def goal():
        go(A, '#/admin'); A.click('[role=tab] >> nth=0'); A.wait_for_selector('.goal:has-text("of 150 followers")'); shot(A, 's-goal'); A.click('text=Change goal'); A.fill('[aria-label="New goal"]', '300'); A.click('text=Save goal'); A.wait_for_selector('.goal:has-text("of 300")'); go(B, '#/u/cench'); B.wait_for_selector('.fndr'); shot(B, 's-founder'); wide(B); go(A, '#/u/keza'); A.wait_for_selector('.prof-un'); assert A.locator('.fndr').count() == 0
    def readable():
        """Every message shape on every wallpaper, dark and light: words against what is behind them."""
        go(B, '#/messages'); B.click('.conv:has-text("Lucky")'); go(A, '#/messages'); A.click('.conv:has-text("Keza")'); send(A, 'Are you coming tonight? See https://example.com'); B.fill('.t-input', 'Yes, at eight'); B.click('.ibtn.send'); send(A, 'Great'); B.fill('.t-input', '*Bring* water'); B.click('.ibtn.send'); A.wait_for_selector('.bub:has-text("Bring")')
        for th in ('dark', 'light'):
            A.evaluate(f"localStorage.setItem('bc.theme','{th}')"); go(A, '#/messages'); A.reload(); A.wait_for_selector('.conv'); A.click('.conv:has-text("Keza")'); A.wait_for_selector('.bub.theirs'); A.wait_for_timeout(500)
            for bu in 'glass flat line soft comic pixel candy paper glassy leaf cut plain'.split():
                A.evaluate("(v) => { document.documentElement.dataset.bub = v; }", bu); A.wait_for_timeout(60); shot(A, f'z-{th}-{bu}')
            for wa in ('w8', 'w13', 'w18', 'w10', 'w16', 'w19'): A.evaluate("(w) => { localStorage.setItem('bc.wall', w); document.documentElement.dataset.bub = 'plain'; }", wa); A.reload(); A.wait_for_selector('.bub.theirs'); A.evaluate("document.documentElement.dataset.bub='plain'"); A.wait_for_timeout(350); shot(A, f'y-{th}-{wa}')
        go(A, '#/studio'); A.click('text=Reset')
    for n, f in (('sign up, the Bluetooth logo is back', join), ('design studio: 14 looks, code, undo, frame, name, mood', studio), ('poll, tic-tac-toe, dice, pick, event, four in a row', cards), ('effects, hidden words, sums, double tap heart', effects), ('photo for one look, drawing', once), ('saved, reminder, send later, cancel', kept), ('disappearing, numbers, text file', timer), ('swipe to reply', swipe), ('app lock, my data, shortcuts', lock), ('an idea reaches the owner', idea), ('follower goal and founder badge', goal), ('message shapes', readable)):
        if not only or n in only: step(n, f)
    finish()
