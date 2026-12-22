import json, time
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3111/'
PW = 'correct-horse-9'

class Session:
    """One browser with named users, each in their own isolated context (own storage)."""
    def __init__(self, w=1440, h=900, mobile=False):
        self.pw = sync_playwright().start()
        self.b = self.pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
        self.w, self.h, self.mobile = w, h, mobile
        self.pages = {}
        self.logs = []

    def page(self, name, url=BASE):
        if name in self.pages:
            return self.pages[name]
        kw = dict(viewport={'width': self.w, 'height': self.h}, device_scale_factor=1)
        if self.mobile:
            kw.update(is_mobile=True, has_touch=True, device_scale_factor=2)
        ctx = self.b.new_context(**kw)
        ctx.add_init_script("try{localStorage.setItem('bc.perms','1');localStorage.getItem('bc.start')||localStorage.setItem('bc.start','home');localStorage.getItem('bc.festive')||localStorage.setItem('bc.festive','off')}catch{}")
        pg = ctx.new_page()
        pg.on('console', lambda m, n=name: self.logs.append((n, 'console.' + m.type, m.text)) if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e, n=name: self.logs.append((n, 'pageerror', (getattr(e, 'stack', None) or str(e))[:900])))
        pg.on('response', lambda r, n=name: self.logs.append((n, 'http' + str(r.status), r.url)) if r.status >= 400 and '/rpc/' not in r.url else None)
        pg.goto(url, wait_until='load')
        pg.wait_for_timeout(600)
        self.pages[name] = pg
        return pg

    def close(self):
        self.b.close()
        self.pw.stop()

    def report(self):
        bad = [l for l in self.logs if 'accounts.google' not in l[2]]
        print('--- logs (%d) ---' % len(bad))
        for l in bad[:30]:
            print(l)

def signup(pg, username, name, pw=PW, source='friend'):
    """Goes through the sign-up steps like a person: name, username, birthday, password, how they found the app."""
    if pg.locator('.step').count() == 0:
        pg.click('text=Create new account')
    nxt = lambda: pg.click('.step button[type=submit]')
    pg.fill('#a-name', name); nxt()
    pg.fill('#a-username', username); pg.wait_for_selector('.uchk svg'); nxt()
    pg.select_option('#a-m', '5'); pg.select_option('#a-d', '17'); pg.select_option('#a-y', '2001'); nxt()
    pg.fill('#a-password', pw); nxt()
    pg.wait_for_selector('.how-g, .num-card')
    if pg.locator('.how-g').count():
        pg.click('.how-g button:has-text("%s")' % {'friend': 'A friend', 'lucky': 'Lucky'}[source]); nxt()
    pg.wait_for_selector('.num-card', timeout=8000)
    if pg.locator('.wel-o input').count(): pg.locator('.wel-o input').uncheck()
    pg.click('text=Start chatting')
    pg.wait_for_selector('.shell', timeout=8000)
    pg.click('text=I saved them')
    pg.wait_for_timeout(300)

def login(pg, username, pw=PW):
    if pg.locator('.step').count(): pg.click('.auth-switch .lnk-btn')
    pg.fill('#a-username', username)
    pg.fill('#a-password', pw)
    pg.click('.auth button[type=submit]')
    pg.wait_for_selector('.shell', timeout=8000)
    pg.wait_for_timeout(500)


def shot(pg, path, full=False):
    pg.wait_for_timeout(250)
    pg.screenshot(path=path, full_page=full)
