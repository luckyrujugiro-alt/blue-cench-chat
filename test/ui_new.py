from ui import *
import struct, zlib
def png(path, c, w=900, hgt=700):
    raw = b''.join(b'\0' + bytes(v for x in range(w) for v in (min(255, c[0] + x * 90 // w), min(255, c[1] + y * 80 // hgt), c[2])) for y in range(hgt))
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, hgt, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw, 1)) + ch(b'IEND', b''))
png('/tmp/a.png', (10, 80, 160)); png('/tmp/b.png', (150, 60, 40))
def go(pg, h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(450)
def rpc(pg, m, a={}): return pg.evaluate("""async ([m,a]) => (await (await fetch('/rpc/'+m,{method:'POST',headers:{'content-type':'application/json','x-blue-cench':'1'},body:JSON.stringify(a)})).json())""", [m, a])
def ok(x): assert x['ok'], x; return x['data']
def wide(pg): r = pg.evaluate("[document.documentElement.scrollWidth, innerWidth]"); assert r[0] <= r[1], f'wider than the screen: {r} {pg.url}'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    A = person(b, 'keza', 1440, 900, perms=True); B = person(b, 'mira', 390, 844, mobile=True)
    shot(A, 'n-auth'); shot(B, 'n-auth-phone')
    def join():
        signup(A, 'keza', 'Keza Uwase'); A.wait_for_selector('text=Allow what you want to use'); A.wait_for_selector('.perms li:has-text("Camera") .ok'); shot(A, 'n-perms'); A.click('.dlg-f .btn')
        signup(B, 'mira', 'Mira Tesfaye'); shot(A, 'n-home-empty'); shot(B, 'n-home-empty-phone'); wide(A); wide(B)
    def words():
        A.click('.say'); A.fill('.say-t', 'Good morning Kigali. Who is up for a walk on the hill today? #kigali'); A.click('text=Share text post'); A.wait_for_selector('.ptext.big')
        A.click('.say'); A.set_input_files('.dlg input[type=file]', '/tmp/a.png'); A.fill('#cp-cap', 'Lake light #kigali #rwanda'); A.click('.cmp-form >> text=Share'); A.wait_for_selector('.post .mc-img')
    def tabs():
        B.click('.tabbar [aria-label=Explore]'); B.fill('.only-s input', 'keza'); B.wait_for_selector('.sres .urow:has-text("keza")'); B.click('.sres .urow button:text-is("Follow")'); B.click('[role=tab]:has-text("Posts")'); B.fill('.only-s input', 'walk'); B.wait_for_selector('.sres .tile-t'); shot(B, 'n-search-phone'); wide(B)
        A.fill('.tbar input', 'mira'); A.wait_for_selector('.sres .urow:has-text("mira")'); shot(A, 'n-search'); A.click('.sres .urow button:has-text("Follow")'); go(A, '#/')
    def seen():
        go(B, '#/'); B.wait_for_selector('.post'); B.wait_for_timeout(1500); B.mouse.wheel(0, 700); B.wait_for_timeout(3300); assert ok(rpc(A, 'myStats'))['total']['views'] >= 1
        shot(B, 'n-home-phone')
    def cover():
        go(A, '#/settings'); A.set_input_files('.cov-b input', '/tmp/b.png'); A.wait_for_selector('.set .cover img'); shot(A, 'n-settings'); go(A, '#/u/keza'); A.wait_for_selector('.cover img'); shot(A, 'n-profile'); go(B, '#/u/keza'); B.wait_for_selector('.cover img'); shot(B, 'n-profile-phone'); wide(B)
    def group():
        go(A, '#/messages'); A.click('[aria-label="New message"]'); A.click('text=New group'); A.fill('#g-t', 'Hill Walkers'); A.fill('.dlg-search input', 'mira'); A.click('.pickc:has-text("mira")'); A.click('text=Create group'); A.wait_for_selector('.t-input'); send(A, 'Hello walkers')
        A.click('[aria-label="Attach"]'); A.click('text=Announcement'); A.fill('.dlg textarea', 'We meet at 7 at the big tree.'); A.click('text=Send to everyone'); A.wait_for_selector('.is-ann')
        A.click('.t-who'); A.locator('.switch-row', has_text='Public group').locator('input').click(); A.wait_for_timeout(400); A.click('text=Photos, videos and files'); A.wait_for_selector('text=No photos or videos yet'); A.keyboard.press('Escape'); A.keyboard.press('Escape')
        shot(A, 'n-chat'); go(B, '#/messages'); B.click('.conv:has-text("Hill Walkers")'); B.wait_for_selector('.is-ann'); shot(B, 'n-chat-phone'); wide(B)
        assert ok(rpc(B, 'searchAll', {'q': 'hill', 'kind': 'groups'}))['items'][0]['joined']
    def note():
        go(B, '#/messages'); B.click('text=Share a note'); B.fill('.dlg .fld', 'On my way up'); B.click('.dlg .btn.primary'); B.wait_for_selector('.note-b.mine'); A.reload(); go(A, '#/messages'); A.click('.note-b:has-text("On my way up")'); A.fill('.dlg .fld', 'See you there'); A.click('.dlg button:has-text("Send")'); A.wait_for_selector('.bub .note-q')
    def archive():
        go(A, '#/messages'); c = A.locator('.conv', has_text='Mira'); c.click(button='right'); A.click('.sheet-i:has-text("Archive")'); A.wait_for_selector('.arch-b'); assert A.locator('.convs a.conv', has_text='Mira').count() == 0; A.click('.arch-b'); A.wait_for_selector('.convs a.conv:has-text("Mira")'); shot(A, 'n-archive'); A.locator('.conv', has_text='Mira').click(button='right'); A.click('text=Move out of archive'); A.click('[aria-label="Back to chats"]'); A.wait_for_selector('.convs a.conv:has-text("Mira")')
    def story():
        go(A, '#/'); A.click('.tray-plus'); A.click('[role=tab]:has-text("Text")'); A.fill('.sc-text textarea', 'Hill day'); A.click('text=Share to your story'); A.wait_for_timeout(700); go(B, '#/explore'); go(B, '#/'); B.wait_for_timeout(600); B.locator('.tray-i', has_text='keza').locator('button').click(); B.click('[aria-label="React 🔥"]'); B.wait_for_selector('.sv-rx .on'); shot(B, 'n-story-phone'); B.click('.sv-x')
        go(A, '#/notifications'); A.wait_for_selector('text=reacted to your story'); shot(A, 'n-notifs')
    def highlight():
        go(A, '#/u/keza'); A.click('.hl-i:has-text("New")'); A.click('.arch-i'); A.fill('.hl-foot input', 'Hills'); A.click('.hl-foot button'); A.click('.hl-i:has-text("Hills")'); A.click('[aria-label="Edit highlight"]'); A.fill('.hl-foot input', 'Walks'); A.click('.hl-foot button'); A.wait_for_selector('.hl-i:has-text("Walks")')
    def shop():
        go(B, '#/business'); B.select_option('#b-c', 'Food and drink'); B.fill('#b-phone', '+250 780 000 000'); B.click('text=Create business page'); B.click('.phead >> text=New product'); B.set_input_files('.dlg input[type=file]', '/tmp/b.png'); B.wait_for_selector('.thumbs img'); B.fill('#pr-t', 'Hill coffee beans'); B.fill('#pr-p', '8,000 RWF'); B.click('text=Save product'); B.wait_for_selector('.prod'); shot(B, 'n-business-phone'); wide(B)
        B.click('.prod'); B.click('text=Promote'); B.click('text=7 days'); B.wait_for_timeout(400); go(A, '#/admin'); A.click('[role=tab]:has-text("Promotions")'); A.click('.rep >> text=Approve'); A.wait_for_timeout(400); shot(A, 'n-admin-ads')
        go(A, '#/shop'); A.wait_for_selector('.prod'); A.click('.prod'); A.wait_for_selector('text=Message the seller'); shot(A, 'n-product'); A.reload(); go(A, '#/'); A.wait_for_selector('.promo >> text=Promoted'); wide(A)
    def announce():
        go(A, '#/admin'); A.click('[role=tab]:has-text("Announce")'); A.fill('#an-t', 'Welcome to Blue Cench 3'); A.fill('#an-b', 'New look, nearby chat and more.'); A.click('text=Send to everyone'); B.wait_for_selector('.ann'); go(B, '#/'); shot(B, 'n-announce-phone'); B.click('[aria-label="Close announcement"]'); B.wait_for_selector('.ann', state='detached'); A.click('[aria-label="Close announcement"]')
    def pages():
        for n in ('stats', 'rewards', 'help', 'shop', 'business', 'calls', 'saved', 'explore', 'settings', 'admin', 'nearby', 'notifications', 'messages', '', 'u/mira'):
            for pg, k in ((A, ''), (B, '-phone')): go(pg, '#/' + n); pg.wait_for_timeout(300); wide(pg); shot(pg, 'n-p-' + (n or 'home').replace('/', '-') + k)
        for w in (320, 768, 1024, 1920):
            A.set_viewport_size({'width': w, 'height': 900})
            for n in ('', 'messages', 'explore', 'u/keza', 'settings', 'stats', 'help', 'shop', 'rewards', 'nearby', 'admin', 'business'): go(A, '#/' + n); wide(A)
            go(A, '#/'); shot(A, f'n-w{w}')
    for n, f in (('sign up and permissions', join), ('text post and photo post', words), ('search tabs and follow', tabs), ('views are counted', seen), ('cover photo', cover), ('group, announcement, public group', group), ('note reply', note), ('archive', archive), ('story reaction', story), ('edit a highlight', highlight), ('business, product, promotion', shop), ('announcement', announce), ('every page fits every width', pages)):
        if not only or n in only: step(n, f)
    finish()
