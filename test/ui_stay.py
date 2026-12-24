"""Nobody is put out while the server sleeps, restarts or has a fault. Only a real sign-out ends the session."""
from ui import *
import subprocess, os
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); A = person(b, 'lucky'); B = person(b, 'keza', 390, 844, True); H = {'content-type': 'text/html'}
    def fake(code, body, h): return lambda r: r.fulfill(status=code, body=body, headers=h)
    def join(): signup(A, 'cench', 'bluecenchchat'); B.reload(); signup(B, 'doreen', 'Mutoni Doreen')
    def faults():
        for code, body, h in ((503, '<h1>Waking up</h1>', H), (200, '<html>Loading service</html>', H), (404, 'Not Found', H), (401, '<html>proxy</html>', H), (429, 'slow down', H), (500, '{"ok":false,"error":{"code":"error","message":"x"}}', {'content-type': 'application/json'})):
            B.route('**/rpc/**', fake(code, body, h)); B.reload(); B.wait_for_selector('.shell'); B.wait_for_timeout(300); assert B.locator('.auth').count() == 0, code; B.unroute('**/rpc/**'); B.reload(); B.wait_for_selector('.shell'); assert B.evaluate("!!localStorage.getItem('bc.me')"), code
    def restart():
        env = {**os.environ, 'KEEP': '1'}; subprocess.run(['bash', 'test/restart.sh', 'SWEEP_MS=1000'], env=env, check=True)
        for pg in (A, B): pg.wait_for_timeout(1500); assert pg.locator('.shell').count() == 1; pg.reload(); pg.wait_for_selector('.shell')
    def names():
        A.evaluate("fetch('/rpc/logout',{method:'POST',headers:{'content-type':'application/json','x-blue-cench':'1'},body:'{}'})"); A.wait_for_timeout(500); A.reload(); A.wait_for_selector('.auth'); A.fill('#a-username', 'BlueCenchChat'); A.fill('#a-password', 'wrong-one'); A.press('#a-password', 'Enter'); A.wait_for_selector('text=are separate'); A.fill('#a-password', 'password-1'); A.press('#a-password', 'Enter'); A.wait_for_selector('.shell')
        assert A.evaluate("JSON.parse(localStorage.getItem('bc.me')).username") == 'cench'
    for n, f in (('sign up', join), ('server asleep or faulty: still in', faults), ('real restart: still in', restart), ('signed out for real, then in with the display name', names)): step(n, f)
    finish()
