import json, time
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3111/'
PW = 'correct-horse-9'

class Session:
    """One browser with named users, each in their own isolated context (own storage)."""
    def __init__(self, w=1440, h=900, mobile=False):
        self.pw = sync_playwright().start()
        self.b = self.pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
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
        ctx.add_init_script("try{localStorage.setItem('bc.perms','1')}catch{}")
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

def signup(pg, username, name, pw=PW):
    if pg.locator('#a-name').count() == 0:
        pg.click('.auth-switch .lnk-btn')
    pg.fill('#a-username', username)
    pg.fill('#a-name', name)
    pg.fill('#a-password', pw)
    pg.click('.auth button[type=submit]')
    pg.wait_for_selector('.shell', timeout=8000)
    if pg.locator('text=I saved them').count() or pg.wait_for_timeout(400) or pg.locator('text=I saved them').count(): pg.click('text=I saved them')
    pg.wait_for_timeout(500)

def login(pg, username, pw=PW):
    pg.fill('#a-username', username)
    pg.fill('#a-password', pw)
    pg.click('.auth button[type=submit]')
    pg.wait_for_selector('.shell', timeout=8000)
    if pg.locator('text=I saved them').count() or pg.wait_for_timeout(400) or pg.locator('text=I saved them').count(): pg.click('text=I saved them')
    pg.wait_for_timeout(500)

def shot(pg, path, full=False):
    pg.wait_for_timeout(250)
    pg.screenshot(path=path, full_page=full)
