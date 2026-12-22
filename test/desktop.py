from ui import *
import subprocess, shutil
APP = os.environ.get('APP', '/tmp/rel/Blue Cench-linux-x64/blue-cench'); ps = []
def launch(n, dbg, port):
    d = f'/tmp/bcapp-{n}'; shutil.rmtree(d, ignore_errors=True); os.makedirs(d)
    ps.append(subprocess.Popen(['xvfb-run', '-a', APP, '--no-sandbox', f'--remote-debugging-port={dbg}', '--use-fake-device-for-media-stream', '--no-proxy-server', '--disable-gpu'], env={**os.environ, 'HOME': d, 'XDG_CONFIG_HOME': d + '/cfg', 'BC_PROFILE': d, 'BC_LAN_PORT': '47996', 'PORT': str(port), 'HTTPS_PORT': str(port + 400), 'LAN_BEACON': '0', 'SCRYPT_N': '1024', 'BC_TUNNEL': '/tmp/faketunnel'}, stdout=open(f'/tmp/bcapp-{n}.log', 'w'), stderr=subprocess.STDOUT, start_new_session=True))
try:
    t = time.time(); launch('a', 9331, 3600); launch('b', 9332, 3700)
    with sync_playwright() as p:
        def win(n, dbg):
            for _ in range(120):
                try:
                    b = p.chromium.connect_over_cdp(f'http://127.0.0.1:{dbg}'); pg = [x for c in b.contexts for x in c.pages if 'localhost' in x.url]
                    if pg: break
                    b.close()
                except Exception: pass
                time.sleep(.5)
            pg = pg[0]; pg.set_default_timeout(12000); S.pages[n] = pg; pg.on('pageerror', lambda e: logs.append((n, 'PAGE ERROR ' + str(e)[:300]))); return pg
        A = win('a', 9331); B = win('b', 9332); print(f'started in {time.time()-t:.1f}s')
        def first():
            signup(A, 'keza', 'Keza Uwase'); signup(B, 'eric', 'Eric Mugisha')
            for x in (A, B): x.wait_for_selector('.perms'); assert 'On' in x.inner_text('.perms li:has-text("Bluetooth")'), x.inner_text('.perms'); x.click('.dlg-f .btn'); x.evaluate("location.hash='#/nearby'")
        def talk():
            A.wait_for_selector('.nb-r:has-text("Eric Mugisha")', timeout=20000); A.click('.nb-r >> text=Ask to chat'); B.click('.nb-r >> text=Accept'); A.click('.conv:has-text("Eric")'); send(A, 'Hello from the desktop app'); B.wait_for_selector('.bub:has-text("Hello from the desktop app")'); A.wait_for_selector('.tick.read'); print('      ', A.inner_text('.nb-st').replace('\n', ' | ')); shot(A, 'd-app'); assert 'Bluetooth is off or missing' in A.inner_text('.nb-st'), 'the Bluetooth helper did not start'
        def call(): A.click('[aria-label="Video call"]'); B.click('[aria-label="Accept"]'); playing(A, '.ct video'); hearing(B); A.click('[aria-label="Hang up"]')
        def big(): # 700 MB from one app to the other with no server between them, saved in Downloads
            import hashlib
            f = '/tmp/film.bin'; part = os.urandom(1 << 20)
            with open(f, 'wb') as o:
                for i in range(700): o.write(i.to_bytes(4, 'big') + part[4:])
            cd = A.context.new_cdp_session(A); root = cd.send('DOM.getDocument'); node = cd.send('DOM.querySelector', {'nodeId': root['root']['nodeId'], 'selector': '.t-comp input[type=file]'}); cd.send('DOM.setFileInputFiles', {'files': [f], 'nodeId': node['nodeId']}); B.click('.conv:has-text("Keza")') if not B.locator('.dropc').count() else None; B.wait_for_selector('.dropc:has-text("film.bin")'); t0 = time.time(); B.click('.dropc .btn.primary'); B.wait_for_timeout(2500); shot(B, 'd-big'); B.wait_for_selector('.dropc:has-text("Saved in Downloads")', timeout=150000); el = time.time() - t0
            md = lambda x: hashlib.md5(open(x, 'rb').read()).hexdigest(); import glob; g = [x for x in glob.glob('/tmp/bcapp-b/**/film.bin', recursive=True)][0]; assert md(g) == md(f), 'the file changed on the way'; print(f'       700 MB in {el:.0f} s'); os.remove(f); os.remove(g)
        def door(): # the page cannot reach anything outside the short list
            assert A.evaluate("typeof require + typeof process") == 'undefinedundefined'; assert 'Not allowed' in A.evaluate("window.bcNative.call('constructor').catch(e => e.message)"); assert 'not valid' in A.evaluate("window.bcNative.call('connect', { addr: 'file:1' }).catch(e => e.message)")
        def invite():
            A.evaluate("location.hash='#/messages'"); A.click('.side >> text=More'); A.click('.sheet-i:has-text("Invite people")'); A.click('.inv .btn.primary'); A.wait_for_selector('.qr-c', timeout=60000); assert 'trycloudflare.com' in A.inner_text('.inv-u'); shot(A, 'd-invite'); A.click('text=Stop the link'); A.wait_for_selector('.inv .btn.block'); A.keyboard.press('Escape'); A.evaluate("location.hash='#/nearby'")
        for n, f in (('start and sign up', first), ('invite link and QR code', invite), ('nearby chat between two apps', talk), ('nearby video call', call), ('700 MB file without internet', big), ('the page stays locked in', door)): step(n, f)
        fails and print(open('/tmp/bcapp-a.log').read()[-1500:])
        finish()
finally:
    import signal
    for x in ps:
        try: os.killpg(x.pid, signal.SIGTERM)
        except ProcessLookupError: pass
