"""A call where direct connections are forbidden, so everything must pass through the TURN relay."""
from ui import *
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); b2 = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    A = person(b, 'mira'); B = person(b2, 'jonas'); signup(A, 'mira', 'Mira'); signup(B, 'jonas', 'Jonas')
    def relay():
        A.goto(BASE + '/#/u/jonas'); A.click('.prof-btns .btn:has-text("Message")'); A.click('.t-head [aria-label="Video call"]'); B.click('[aria-label="Answer with video"]'); hearing(A); playing(B, '.ct.cam video'); A.wait_for_selector('.call-t span:has-text("via relay")', timeout=8000); print('       ', A.inner_text('.call-t').replace('\n', ' ')); A.click('[aria-label="End call"]')
    step('video call through the relay only', relay)
    def check(): A.goto(BASE + '/#/settings'); A.click('text=Run the check'); A.wait_for_selector('.checks .ok:has-text("relay server works")', timeout=15000)
    step('call check in Settings recognises the relay', check)
    b.close(); b2.close()
finish()
