"""End-to-end run against the real server build: two people use the app together."""
import sys, traceback
sys.path.insert(0, 'test')
from e2e_lib import *

W = int(sys.argv[1]) if len(sys.argv) > 1 else 1440
H = int(sys.argv[2]) if len(sys.argv) > 2 else 900
MOBILE = W < 700
TAG = 'm' if MOBILE else 'd'
S = Session(W, H, mobile=MOBILE)
fails = []

def step(name, fn):
    try:
        fn()
        print('ok    ', name)
    except Exception as e:
        fails.append(name)
        print('FAIL  ', name, '->', str(e).split('\n')[0][:300])
        for n, pg in S.pages.items():
            try: pg.screenshot(path=f'/tmp/shots/{TAG}-FAIL-{name.replace(" ", "_")}-{n}.png')
            except Exception: pass

def sh(pg, name): shot(pg, f'/tmp/shots/{TAG}-{name}.png')

a = b = None
def s_signup():
    global a, b
    a = S.page('mira')
    signup(a, 'mira', 'Mira Uwase')
    sh(a, '01-home-empty')
    b = S.page('jonas')
    signup(b, 'jonas', 'Jonas Habimana')

def open_create(pg, item):
    if MOBILE: pg.click('.tabbar button[aria-label=Create]')
    else: pg.click('.side button.nv:has-text("Create")')
    pg.wait_for_selector('.sheet')
    pg.click(f'.sheet-i:has-text("{item}")')

def s_post():
    open_create(a, 'Post')
    a.wait_for_selector('.drop.big')
    a.set_input_files('input[type=file]', ['test/imgs/hills1.jpg', 'test/imgs/hills2.jpg'])
    a.wait_for_selector('.cmp', timeout=8000)
    a.fill('#cp-cap', 'Morning light over the hills of Kigali #kigali #sunrise')
    a.fill('#cp-loc', 'Kigali, Rwanda')
    a.click('.flt-i:has-text("Aqua")')
    sh(a, '02-composer')
    a.click('.cmp-form .btn.primary')
    a.wait_for_selector('.post', timeout=10000)
    a.wait_for_timeout(700)
    sh(a, '03-home-post')

def s_second_post():
    open_create(a, 'Post')
    a.wait_for_selector('.drop.big')
    a.set_input_files('input[type=file]', ['test/imgs/tall.jpg'])
    a.wait_for_selector('.cmp', timeout=8000)
    a.fill('#cp-cap', 'Evening walk. #kigali')
    a.click('.cmp-form .btn.primary')
    for _ in range(60):
        if a.locator('.post').count() >= 2: break
        a.wait_for_timeout(250)
    assert a.locator('.post').count() >= 2, 'second post did not appear'

def s_follow_feed():
    b.goto(BASE + '#/explore'); b.wait_for_selector('.tile', timeout=8000)
    sh(b, '10-explore')
    b.fill('.searchbar.only-s input' if MOBILE else '.tbar input', 'mir')
    b.wait_for_selector('.sres .urow', timeout=8000)
    sh(b, '11-search')
    b.click('.sres .urow-main')
    b.wait_for_selector('.prof-h', timeout=8000)
    sh(b, '12-profile-other')
    b.click('.prof-btns .btn:has-text("Follow")')
    b.wait_for_selector('.prof-btns .btn:has-text("Following")', timeout=5000)
    b.goto(BASE + '#/')
    b.wait_for_selector('.post', timeout=8000)
    b.wait_for_timeout(500)
    sh(b, '13-home-feed')

def s_like_comment():
    b.locator('.post').first.locator('.mc').dblclick()
    b.wait_for_timeout(300)
    b.locator('.post').first.locator('.cinput').fill('Gorgeous light! Where exactly is this?')
    b.locator('.post').first.locator('.cform .lnk-btn:has-text("Post")').click()
    b.wait_for_selector('.allc', timeout=5000)
    assert '1 like' in b.locator('.post').first.locator('.likes').inner_text(), 'like not counted'
    sh(b, '14-liked')

def s_modal():
    b.locator('.post').first.locator('.allc').click()
    b.wait_for_selector('.pv.modal', timeout=5000)
    b.wait_for_timeout(600)
    sh(b, '15-post-modal')
    b.locator('.pv.modal .cinput').fill('@mira second thought')
    b.locator('.pv.modal .cform .lnk-btn:has-text("Post")').click()
    for _ in range(40):
        if b.locator('.pv.modal .cm').count() >= 2: break
        b.wait_for_timeout(150)
    assert b.locator('.pv.modal .cm').count() >= 2, 'comment did not appear'
    b.keyboard.press('Escape') if not MOBILE else b.click('.pv-x')
    b.wait_for_selector('.pv-back', state='detached', timeout=3000)

def s_notifs():
    a.goto(BASE + '#/notifications'); a.wait_for_selector('.nrow', timeout=8000)
    a.wait_for_timeout(400)
    sh(a, '16-notifications')
    n = a.locator('.nrow').count()
    assert n >= 3, f'expected >=3 notification rows, got {n}'

def s_story():
    open_create(a, 'Story')
    a.wait_for_selector('.seg-tabs')
    a.click('.seg-tabs .tab:has-text("Text")')
    a.fill('.sc-text textarea', 'Good morning from the hills')
    a.click('.bgdot.g3')
    sh(a, '20-story-composer')
    a.click('.dlg-f .btn.primary')
    a.wait_for_selector('.dlg', state='detached', timeout=8000)
    open_create(a, 'Story')
    a.wait_for_selector('.seg-tabs')
    a.set_input_files('.sc-body input[type=file]', ['test/imgs/wide.jpg'])
    a.wait_for_selector('.sc-prev', timeout=8000)
    a.fill('.sc-body .fld', 'Sunset')
    a.click('.dlg-f .btn.primary')
    a.wait_for_selector('.dlg', state='detached', timeout=8000)

def s_story_view():
    b.goto(BASE + '#/')
    b.click('.tabbar a[aria-label=Home]' if MOBILE else '.side a.nv:has-text("Home")')
    b.wait_for_selector('.tray-i .av-btn', timeout=8000)
    b.wait_for_timeout(600)
    sh(b, '21-tray')
    b.locator('.tray-i').nth(1).locator('.av-btn').click()
    b.wait_for_selector('.sv-box .sv-media', timeout=8000)
    b.wait_for_timeout(900)
    sh(b, '22-story-view')
    b.fill('.sv-reply input', 'Beautiful!')
    b.click('.sv-reply .lnk-btn')
    b.wait_for_timeout(500)
    b.keyboard.press('ArrowRight')
    b.wait_for_timeout(800)
    sh(b, '23-story-view-2')
    b.click('.sv-x')
    b.wait_for_selector('.sv-box', state='detached', timeout=3000)

def s_dm():
    b.goto(BASE + '#/u/mira')
    b.wait_for_selector('.t-input', timeout=8000)
    b.fill('.t-input', 'Hi Mira! Loved the sunrise post.')
    b.click('.t-form .lnk-btn')
    b.wait_for_selector('.bub.mine', timeout=5000)
    b.set_input_files('.t-form input[type=file]', ['test/imgs/hills2.jpg'])
    b.wait_for_selector('.bub-img', timeout=8000)
    sh(b, '30-thread-b')
    a.goto(BASE + '#/messages')
    a.wait_for_selector('.conv', timeout=8000)
    sh(a, '31-conv-list-a')
    a.click('.conv')
    a.wait_for_selector('.t-input', timeout=8000)
    a.wait_for_timeout(600)
    sh(a, '32-thread-a')
    assert a.locator('.bub.theirs').count() >= 2, 'A should see both messages'

def s_profile_self():
    a.goto(BASE + '#/u/mira')
    a.wait_for_selector('.prof-h', timeout=8000)
    a.wait_for_timeout(600)
    sh(a, '40-profile-self')

def s_settings():
    a.goto(BASE + '#/settings'); a.wait_for_selector('.settings', timeout=8000)
    sh(a, '41-settings', ) if False else sh(a, '41-settings')

def s_admin():
    a.goto(BASE + '#/admin'); a.wait_for_selector('.admin .stats-g', timeout=8000)
    sh(a, '42-admin')

def s_tag():
    a.goto(BASE + '#/tag/kigali'); a.wait_for_selector('.tile', timeout=8000)
    sh(a, '43-tag')

def s_theme():
    a.goto(BASE + '#/'); a.wait_for_timeout(300)
    a.evaluate("localStorage.setItem('cench.theme','light')")
    a.reload(); a.wait_for_selector('.post', timeout=8000); a.wait_for_timeout(600)
    sh(a, '50-light-home')
    a.goto(BASE + '#/u/mira'); a.wait_for_timeout(700)
    sh(a, '51-light-profile')
    a.evaluate("localStorage.setItem('cench.theme','dark')")

try:
    for name, fn in [('signup', s_signup), ('post', s_post), ('second post', s_second_post), ('follow and feed', s_follow_feed), ('like and comment', s_like_comment),
                     ('post modal', s_modal), ('notifications', s_notifs), ('stories create', s_story), ('stories view', s_story_view), 
                     ('profile', s_profile_self), ('settings', s_settings), ('admin', s_admin), ('tag page', s_tag), ('light theme', s_theme)]:
        step(name, fn)
finally:
    S.report()
    S.close()
    print('FAILED:', fails if fails else 'none')
