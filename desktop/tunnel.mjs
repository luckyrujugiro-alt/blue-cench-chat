// "Invite people": gives this Blue Cench a temporary https address through a free Cloudflare quick tunnel.
// The helper program is Cloudflare's own cloudflared (Apache-2.0). It is downloaded once, and only used when its fingerprint is right.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const V = '2026.12.2', FILES = { win32: ['cloudflared-windows-amd64.exe', '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264'], linux: ['cloudflared-linux-amd64', '758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2'] };
const good = (f, sum) => fs.existsSync(f) && crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') === sum;
export class Tunnel {
  constructor({ dir, emit, fetcher = fetch, program }) { Object.assign(this, { dir, emit, fetcher, program, url: '' }); }
  async get() {
    if (this.program) return this.program;
    const [name, sum] = FILES[process.platform] || []; if (!name) throw new Error('This computer is not supported.');
    const f = path.join(this.dir, V + '-' + name); if (good(f, sum)) return f;
    let r; try { r = await this.fetcher(`https://github.com/cloudflare/cloudflared/releases/download/${V}/${name}`); } catch { throw new Error('No internet. Connect this computer to the internet and try again.'); }
    if (!r.ok) throw new Error('The download did not work. Try again in a moment.');
    const total = Number(r.headers.get('content-length')) || 0, part = f + '.part', parts = []; let n = 0;
    for await (const b of r.body) { parts.push(Buffer.from(b)); n += b.length; if (total) this.emit({ t: 'share', note: `Getting ready, ${Math.round((n / total) * 100)}%` }); }
    fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(part, Buffer.concat(parts), { mode: 0o755 });
    if (!good(part, sum)) { fs.unlinkSync(part); throw new Error('The download was damaged. Try again.'); }
    fs.renameSync(part, f); return f;
  }
  start(port) { return (this.busy ||= this.go(port).finally(() => { this.busy = null; })); }
  async go(port) {
    if (this.url) return this.url; const f = await this.get(); this.emit({ t: 'share', note: 'Making the link' });
    return new Promise((ok, no) => {
      const p = (this.p = spawn(f, ['tunnel', '--no-autoupdate', '--config', path.join(this.dir, 'none.yml'), '--url', 'http://localhost:' + port], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })); let log = '', url = '', done = false;
      const end = (e) => { if (done) return; done = true; clearTimeout(t); e ? (this.stop(), no(e)) : ok((this.url = url)); }, t = setTimeout(() => end(new Error('Cloudflare did not answer. Try again in a minute.')), 60000);
      const read = (d) => { log = (log + d).slice(-20000); url ||= /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(log)?.[0] || ''; if (url && /Registered tunnel connection/.test(log)) end(); };
      p.stdout.on('data', read); p.stderr.on('data', read); p.on('error', () => end(new Error('The link program could not start.')));
      p.on('exit', () => { end(new Error('The link could not be made. Try again in a minute.')); if (this.p === p) { this.p = null; if (this.url) { this.url = ''; this.emit({ t: 'share', url: '' }); } } });
    });
  }
  stop() { const p = this.p; this.p = null; this.url = ''; p?.kill(); }
}
