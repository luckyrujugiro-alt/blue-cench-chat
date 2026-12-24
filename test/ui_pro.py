"""Version 4.4: the founder opens Pro, a person tries it on, uses the trial, pays, gives a gift, and friends see the styles."""
from ui import *
def go(pg, h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(600)
def wide(pg): r = pg.evaluate("[document.documentElement.scrollWidth, innerWidth]"); assert r[0] <= r[1], f'wider than the screen: {r} {pg.url}'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); A = person(b, 'lucky', 1440, 900); B = person(b, 'keza', 1440, 900); C = person(b, 'aline', 390, 844, True)
    def join():
        signup(A, 'cench', 'Lucky'); B.reload(); signup(B, 'keza', 'Keza Uwase'); C.reload(); signup(C, 'aline', 'Aline'); go(B, '#/pro'); B.wait_for_selector('.mc'); assert B.locator('text=Not open yet').count() == 1
    def open_pro():
        go(A, '#/pro'); assert A.locator('text=You own Cench Pro').count() == 1; shot(A, 'p-owner'); A.click('button:has-text("Set the price")'); A.click('.seg-tabs button:has-text("Pro")'); A.check('.switch'); A.fill('.two-f input[type=number]', '2000'); q = A.locator('.pl3 input'); q.nth(0).fill('10'); q.nth(1).fill('25'); q.nth(2).fill('3'); A.fill('[placeholder="078..."]', '0780 000 001'); A.locator('.two-f').nth(1).locator('input').nth(1).fill('Test Name'); A.wait_for_selector('text=1 year 18,000 RWF'); shot(A, 'p-admin'); A.click('button:text-is("Save")'); A.wait_for_selector('text=Saved')
    def try_on():
        B.reload(); B.wait_for_selector('.mc'); wide(B); shot(B, 'p-free'); B.screenshot(path='/tmp/shots/p-free-full.png', full_page=True); B.click('.wd [role=tab]:has-text("Messages")'); B.click('.wd-g button:has-text("Emerald")'); B.wait_for_selector('.wd-c .pb-emerald'); assert B.locator('.pro-n').count() > 0; go(C, '#/u/keza'); assert C.locator('.prof .pro-n').count() == 0
    def trial():
        B.locator('text=Try it free for 3 days').click(); B.wait_for_selector('.pro-wel .mc'); B.wait_for_timeout(700); shot(B, 'p-welcome'); B.click('text=Choose my style'); B.wait_for_selector('text=Wear this')
        for t, v in (('Frame', 'Aurora'), ('Name', 'Hologram'), ('Messages', 'Plasma'), ('Badge', 'Spark'), ('Profile', 'Nebula')): B.click(f'.wd [role=tab]:text-is("{t}")'); x = B.locator(f'.wd-g button:has-text("{v}")'); x.get_attribute('aria-pressed') == 'true' or x.click()
        shot(B, 'p-wear'); B.click('text=Wear this'); B.wait_for_selector('text=You are wearing this'); assert B.locator('text=Try it free').count() == 0
    def seen():
        go(B, '#/u/aline'); B.click('.prof-btns >> text=Message'); B.wait_for_selector('.t-form'); send(B, 'Hello Aline, look at my new style'); go(C, '#/messages'); C.click('.conv:has-text("Keza")'); C.wait_for_selector('.bub.theirs.pb-plasma'); assert C.locator('.t-head .fr-aurora').count() == 1; C.wait_for_selector('.t-who .nm-holo'); assert C.locator('.t-who .pb-spark').count() == 1; C.fill('.t-input', 'So nice!'); C.click('.ibtn.send'); shot(C, 'p-chat-phone'); wide(C); B.wait_for_selector('.bub:has-text("So nice")'); shot(B, 'p-chat'); go(C, '#/u/keza'); C.wait_for_selector('.cover.pc-nebula'); shot(C, 'p-profile-phone')
    def powers():
        go(B, '#/settings'); B.fill('#s-bio', 'x' * 300); B.click('text=Add a link'); B.fill('[aria-label="Name of link 1"]', 'My shop'); B.fill('[aria-label="Address of link 1"]', 'https://mrshopkicks.com'); B.click('text=Save changes'); B.wait_for_selector('text=Profile saved'); go(C, '#/messages'); go(C, '#/u/keza'); C.wait_for_selector('.plinks a:has-text("My shop")')
        go(B, '#/stories'); B.click('text=New story'); B.click('button:has-text("3 days")'); assert B.locator('[role=radio]:has-text("3 days")').get_attribute('aria-checked') == 'true'; B.fill('[aria-label="Story text"]', 'Three days'); B.click('text=Share to your story'); B.wait_for_selector('text=Added to your story')
        go(C, '#/stories'); C.click('text=New story'); C.click('button:has-text("3 days")'); C.wait_for_selector('text=Longer stories come with Cench Pro'); C.keyboard.press('Escape'); C.wait_for_timeout(300)
        if C.locator('.dlg').count(): C.click('.dlg [aria-label="Close"]')
    def pay():
        go(C, '#/pro'); C.wait_for_selector('.plans'); wide(C); C.click('.plan:has-text("1 month")'); go_ = C.locator('.mm-go'); assert go_.get_attribute('href') == 'tel:*182*1*1*0780000001*2000%23', go_.get_attribute('href'); C.click('.mm-Airtel'); assert C.locator('.mm-go').get_attribute('href') == 'tel:*182*1*2*0780000001*2000%23'; C.click('.mm-MTN'); C.click('.plan:has-text("1 year")'); assert '*18000#' in C.inner_text('.mm-c code'); C.locator('.mm').scroll_into_view_if_needed(); C.wait_for_timeout(2500); shot(C, 'p-mm-phone')
        go(B, '#/pro'); B.wait_for_selector('.mm-q svg'); assert B.locator('.mm-go').count() == 0; B.locator('.mm').scroll_into_view_if_needed(); B.wait_for_timeout(500); shot(B, 'p-mm'); C.screenshot(path='/tmp/shots/p-phone-full.png', full_page=True); C.locator('text=This is a gift').click(); C.fill('[aria-label="Their username"]', 'keza'); C.click('.plan:has-text("3 months")'); C.fill('[aria-label="Name or number you paid from"]', 'Aline 078'); C.click('text=I have paid'); C.wait_for_selector('text=Your payment is being checked'); assert C.locator('text=for @keza').count() >= 1; C.locator('.pro-st').scroll_into_view_if_needed(); shot(C, 'p-wait')
        go(A, '#/admin'); A.click('.seg-tabs button:has-text("Pro")'); A.wait_for_selector('text=a gift for @keza'); shot(A, 'p-queue'); A.click('text=It arrived'); A.click('text=Yes, it arrived'); B.wait_for_timeout(500); go(B, '#/notifications'); B.wait_for_selector('text=a gift from Aline'); C.wait_for_selector('.pro-hy .st-paid'); assert C.locator('text=Try it free').count() == 1
    def light():
        B.evaluate("localStorage.setItem('bc.theme','light')"); go(B, '#/pro'); B.reload(); B.wait_for_selector('.mc'); shot(B, 'p-light')
    for n, f in (('sign up', join), ('the founder opens Pro', open_pro), ('try styles on without Pro', try_on), ('free trial and welcome', trial), ('friends see the styles', seen), ('bio, links, longer stories', powers), ('pay, gift, confirm', pay), ('light mode', light)):
        if not only or n in only: step(n, f)
    finish()
