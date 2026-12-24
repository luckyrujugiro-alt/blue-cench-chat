"""Email by Resend and the Open Relay call relay, against stand-ins: a small web service and a real TURN server on this computer."""
from ui import *
import json, threading, subprocess, re, socket
from http.server import BaseHTTPRequestHandler, HTTPServer
IP = subprocess.run(['hostname', '-I'], capture_output=True, text=True).stdout.split()[0]; mails = []; bad = {'on': False}
class W(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, c, o): b = json.dumps(o).encode(); self.send_response(c); self.send_header('content-type', 'application/json'); self.end_headers(); self.wfile.write(b)
    def do_GET(self): self.out(200, [{'urls': 'stun:%s:3479' % IP}, {'urls': 'turn:%s:3479?transport=udp' % IP, 'username': 'u', 'credential': 'p'}]) if 'apiKey=relay-key' in self.path else self.out(401, {'error': 'no'})
    def do_POST(self):
        j = json.loads(self.rfile.read(int(self.headers['content-length'])))
        if bad['on'] or self.headers['authorization'] != 'Bearer mail-key': return self.out(403, {'message': 'The domain is not verified'})
        mails.append(j); self.out(200, {'id': '1'})
threading.Thread(target=HTTPServer(('127.0.0.1', 3198), W).serve_forever, daemon=True).start()
turn = subprocess.Popen(['turnserver', '-n', '--lt-cred-mech', '-u', 'u:p', '-r', 'x', '-L', IP, '-p', '3479', '--min-port', '50000', '--max-port', '50100', '--no-tls', '--no-dtls', '--no-cli', '--pidfile', '/tmp/t3479.pid', '--allow-loopback-peers'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
subprocess.run(['bash', 'test/restart.sh', 'RESEND_API=http://127.0.0.1:3198', 'RESEND_API_KEY=mail-key', 'MAIL_FROM=Blue Cench <no-reply@bluecench.example>', 'METERED_APP=https://cench.metered.live/', 'METERED_KEY=relay-key', 'METERED_API=http://127.0.0.1:3198', 'ICE_RELAY_ONLY=1', 'PUBLIC_URL=' + BASE], check=True)
def go(pg, h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(500)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS); A = person(b, 'lucky', 1440, 900); B = person(b, 'keza', 390, 844, True)
    def join(): signup(A, 'cench', 'Lucky'); B.reload(); signup(B, 'keza', 'Keza')
    def tests():
        go(A, '#/admin'); A.click('[role=tab]:has-text("Server")'); A.click('text=Test the relay'); A.wait_for_selector('.tst.ok:has-text("The relay works")', timeout=14000); A.fill('[aria-label="Send a test email to"]', 'lucky@example.com'); A.click('text=Send a test email'); A.wait_for_selector('.tst.ok:has-text("Sent to lucky@example.com")'); assert mails[-1]['to'] == ['lucky@example.com'] and mails[-1]['from'].startswith('Blue Cench <no-reply@'); A.locator('.tst-r').first.scroll_into_view_if_needed(); shot(A, 'set-tests')
        bad['on'] = True; A.click('text=Send a test email'); A.wait_for_selector('.tst:not(.ok):has-text("not verified")'); bad['on'] = False
    def reset():
        r = B.evaluate("fetch('/rpc/setEmail',{method:'POST',headers:{'content-type':'application/json','x-blue-cench':'1'},body:JSON.stringify({email:'keza@example.com',password:'password-1'})}).then(r=>r.json())"); assert r['ok'], r; B.wait_for_timeout(400); m = mails[-1]; assert 'Confirm' in m['subject'], m; B.goto(re.search(r'http\S+/#/verify/\S+', m['text'])[0]); B.wait_for_timeout(1200)
        B.evaluate("fetch('/rpc/logout',{method:'POST',headers:{'content-type':'application/json','x-blue-cench':'1'},body:'{}'})"); B.wait_for_timeout(300); B.goto(BASE); B.reload(); B.wait_for_selector('.auth'); assert B.evaluate("fetch('/rpc/forgot',{method:'POST',headers:{'content-type':'application/json','x-blue-cench':'1'},body:JSON.stringify({username:'keza'})}).then(r=>r.json())")['data']['mail']; B.wait_for_timeout(500); m = mails[-1]; assert 'Reset' in m['subject'] and '<a href=' in m['html']; open('/tmp/mail.html', 'w').write(m['html'])
        B.goto(re.search(r'http\S+/#/reset/\S+', m['text'])[0]); B.reload(); B.fill('#a-password', 'brand-new-pass'); B.press('#a-password', 'Enter'); B.wait_for_selector('.shell')
    def far():
        go(A, '#/u/keza'); A.click('.prof-btns >> text=Message'); A.wait_for_selector('.t-form'); A.click('.t-head [aria-label*="ideo"]'); B.click('[aria-label="Answer"], [aria-label*="nswer with video"]'); A.wait_for_timeout(3500); x = A.evaluate("[...document.querySelectorAll('video')].some(v=>v.videoWidth>0&&!v.paused)"); assert x; shot(A, 'set-call'); A.click('[aria-label="End call"]')
    for n, f in (('sign up', join), ('test buttons: relay and email, and an honest error', tests), ('confirm email, reset the password by email', reset), ('video call only through the relay', far)): step(n, f)
    turn.terminate(); finish()
