"""Less common paths against the real server: private accounts, notes, highlights, saving, replies, edit/delete, reports, password."""
import sys
sys.path.insert(0, 'test')
from e2e_lib import *

S = Session(1440, 900)
fails = []
def step(name, fn):
    try: fn(); print('ok    ', name)
    except Exception as e:
        fails.append(name); print('FAIL  ', name, '->', str(e).split('\n')[0][:300])
        for n, pg in S.pages.items():
            try: pg.screenshot(path=f'/tmp/shots/more-FAIL-{name.replace(" ", "_")}-{n}.png')
            except Exception: pass
sh = lambda pg, n: shot(pg, f'/tmp/shots/more-{n}.png')
a = b = c = None

def s_users():
    global a, b, c
    a = S.page('mira'); login(a, 'mira')
    b = S.page('jonas'); login(b, 'jonas')
    c = S.page('keza'); signup(c, 'keza', 'Keza Ingabire')

def s_private_follow():
    # keza goes private, jonas requests to follow, keza accepts
    c.goto(BASE + '#/settings'); c.wait_for_selector('.settings')
    c.locator('.switch-row:has-text("Private account") .switch').check()
    c.wait_for_selector('.toast:has-text("private")', timeout=4000)
    b.goto(BASE + '#/u/keza'); b.wait_for_selector('.prof-h')
    sh(b, '01-private-profile')
    assert b.locator('.empty:has-text("This account is private")').count() == 1
    b.click('.prof-btns .btn:has-text("Follow")')
    b.wait_for_selector('.prof-btns .btn:has-text("Requested")', timeout=5000)
    c.goto(BASE + '#/notifications'); c.wait_for_selector('.nrow:has-text("asked to follow")', timeout=8000)
    sh(c, '02-request')
    c.click('.nrow:has-text("asked to follow") .btn:has-text("Confirm")')
    c.wait_for_selector('.nrow:has-text("Confirmed")', timeout=5000)
    b.reload(); b.wait_for_selector('.prof-h')
    assert b.locator('.prof-btns .btn:has-text("Following")').count() == 1, 'follow not accepted'

def s_note():
    a.goto(BASE + '#/messages'); a.wait_for_selector('.notes')
    a.click('.note-b.prompt')
    a.wait_for_selector('.dlg input.fld')
    a.fill('.dlg input.fld', 'Golden hour at Nyamirambo')
    a.click('.dlg .btn.primary')
    a.wait_for_selector('.note-b.mine:has-text("Golden hour")', timeout=5000)
    sh(a, '03-note')

def s_save_reply_edit():
    a.goto(BASE + '#/'); a.wait_for_selector('.post')
    # save the first post
    a.locator('.post').first.locator('.abtn.save').click()
    a.wait_for_selector('.toast:has-text("Saved")', timeout=4000)
    a.goto(BASE + '#/saved'); a.wait_for_selector('.tile', timeout=5000)
    a.goto(BASE + '#/')
    # comment reply thread in the modal
    a.locator('.post').first.locator('.allc').click()
    a.wait_for_selector('.pv.modal .cm:not(.cap-row)', timeout=5000)
    a.locator('.pv.modal .cm:not(.cap-row) .cm-meta button:has-text("Reply")').first.click()
    a.wait_for_timeout(300)
    assert a.locator('.pv.modal .cinput').input_value().startswith('@'), 'reply should start with a mention'
    a.keyboard.type('thank you!')
    a.locator('.pv.modal .cform .lnk-btn:has-text("Post")').click()
    a.wait_for_selector('.pv.modal .cm-more:has-text("reply")', timeout=5000)
    a.click('.pv.modal .cm-more')
    a.wait_for_selector('.pv.modal .cm.nested', timeout=5000)
    sh(a, '04-reply')
    # Escape with an open sheet closes only the sheet
    a.click('.pv.modal .pv-h .ibtn')
    a.wait_for_selector('.sheet')
    a.keyboard.press('Escape')
    a.wait_for_selector('.sheet', state='detached', timeout=3000)
    assert a.locator('.pv.modal').count() == 1, 'Esc should close only the sheet, not the post'
    a.keyboard.press('Escape')
    a.wait_for_selector('.pv-back', state='detached', timeout=3000)

def s_edit_delete():
    a.goto(BASE + '#/'); a.wait_for_selector('.post')
    a.locator('.post').first.locator('.post-h .ibtn').click()
    a.click('.sheet-i:has-text("Edit")')
    a.wait_for_selector('#ep-c')
    a.fill('#ep-c', 'Evening walk, edited. #kigali #walk')
    a.click('.dlg-f .btn.primary')
    a.wait_for_selector('.post:has-text("edited")', timeout=5000)
    # delete the newest post
    a.locator('.post').first.locator('.post-h .ibtn').click()
    a.click('.sheet-i:has-text("Delete")')
    a.wait_for_selector('.dlg.sm')
    a.click('.dlg.sm .btn.danger')
    a.wait_for_selector('.toast:has-text("deleted")', timeout=5000)

def s_highlight():
    a.goto(BASE + '#/u/mira'); a.wait_for_selector('.prof-h')
    a.click('.hl-i:has-text("New")')
    a.wait_for_selector('.arch-i', timeout=6000)
    a.locator('.arch-i').first.click()
    a.fill('.hl-foot .fld', 'Hills')
    sh(a, '05-new-highlight')
    a.click('.hl-foot .btn.primary')
    a.wait_for_selector('.hl-i:has-text("Hills")', timeout=6000)
    a.click('.hl-i:has-text("Hills")')
    a.wait_for_selector('.sv-box', timeout=6000)
    a.wait_for_timeout(600)
    sh(a, '06-highlight-view')
    a.click('.sv-x'); a.wait_for_selector('.sv-box', state='detached', timeout=3000)

def s_report_admin():
    b.goto(BASE + '#/u/mira'); b.wait_for_selector('.prof-h')
    b.locator('.tile').first.click()
    b.wait_for_selector('.pv.modal')
    b.click('.pv.modal .pv-h .ibtn')
    b.click('.sheet-i:has-text("Report")')
    b.wait_for_selector('.dlg')
    b.click('.dlg .sheet-i:has-text("Spam or scam")')
    b.wait_for_selector('.toast:has-text("Thanks")', timeout=4000)
    a.goto(BASE + '#/admin'); a.click('[role=tab]:has-text("Reports")'); a.wait_for_selector('.rep', timeout=6000)
    sh(a, '07-reports')
    a.click('.rep .btn:has-text("Close report")')
    a.wait_for_selector('.toast:has-text("closed")', timeout=4000)

def s_admin_roles():
    a.goto(BASE + '#/admin'); a.wait_for_selector('.urow:has-text("jonas")', timeout=6000)
    row = a.locator('.urow:has-text("jonas")')
    row.locator('button:has-text("Make admin")').click()
    a.wait_for_selector('.dlg.sm'); a.click('.dlg.sm .btn.primary')
    a.wait_for_selector('.toast:has-text("is now an admin")', timeout=5000)
    sh(a, '07b-made-admin')
    b.goto(BASE + '#/admin'); b.wait_for_selector('.stats-g', timeout=8000)   # jonas now sees the admin page, no reload needed
    a.wait_for_selector('.urow:has-text("jonas") button:has-text("Remove admin")', timeout=5000)
    a.locator('.urow:has-text("jonas")').locator('button:has-text("Remove admin")').click()
    a.wait_for_selector('.toast:has-text("Admin rights removed")', timeout=5000)
    b.goto(BASE + '#/explore'); b.wait_for_timeout(300); b.goto(BASE + '#/admin'); b.wait_for_selector('text=Admins only', timeout=8000)

def s_block():
    b.goto(BASE + '#/u/keza'); b.wait_for_selector('.prof-h')
    b.click('.prof-btns [aria-label="More options"]'); b.click('.sheet-i:has-text("Block")')
    b.wait_for_selector('.dlg.sm'); b.click('.dlg.sm .btn.danger')
    b.wait_for_selector('.toast:has-text("Blocked")', timeout=4000)
    b.wait_for_selector('text=You blocked @keza', timeout=5000)
    assert b.locator('.prof-btns .btn:has-text("Unblock")').count() == 1
    sh(b, '08-you-blocked')
    c.goto(BASE + '#/u/jonas'); c.wait_for_selector("text=This page isn't available", timeout=6000)
    sh(c, '08-blocked-view')
    b.click('.prof-btns .btn:has-text("Unblock")'); b.wait_for_selector('.toast:has-text("Unblocked")', timeout=4000)

def s_password():
    c.goto(BASE + '#/settings'); c.wait_for_selector('.settings')
    c.fill('#pw-a', PW); c.fill('#pw-b', 'new-secret-pass-1'); c.fill('#pw-c', 'new-secret-pass-1')
    c.click('button:has-text("Change password")')
    c.wait_for_selector('.form-ok', timeout=5000)
    c.click('button:has-text("Log out")')
    c.wait_for_selector('.auth', timeout=5000)
    login(c, 'keza', 'new-secret-pass-1')

def s_delete_account():
    c.goto(BASE + '#/settings'); c.wait_for_selector('.settings')
    c.click('button:has-text("Delete account")')
    c.wait_for_selector('#del-pw'); c.fill('#del-pw', 'new-secret-pass-1')
    c.click('.dlg .btn.danger')
    c.wait_for_selector('.auth', timeout=6000)

try:
    for n, f in [('sign in three people', s_users), ('private account request', s_private_follow), ('note', s_note), ('save, reply, Escape order', s_save_reply_edit),
                 ('edit and delete post', s_edit_delete), ('highlight', s_highlight), ('report and admin', s_report_admin), ('block', s_block),
                 ('change password', s_password), ('delete account', s_delete_account)]:
        step(n, f)
finally:
    S.report(); S.close(); print('FAILED:', fails or 'none')
