// Starts the small Bluetooth helper and speaks its line protocol.
import { spawn, execFile } from 'node:child_process';
import readline from 'node:readline';
export class Bt {
  constructor(emit, file) { Object.assign(this, { emit, file, wait: new Map(), dial: new Map() }); }
  start() {
    if (this.p) return; const p = (this.p = spawn(this.file, [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }));
    p.on('error', () => { this.p = null; this.emit({ t: 'state', bt: false, note: 'The Bluetooth helper could not start' }); }); p.stdin.on('error', () => {});
    p.on('exit', () => { if (this.p === p) { this.p = null; this.emit({ t: 'state', bt: false }); } });
    readline.createInterface({ input: p.stdout }).on('line', (s) => this.line(s));
  }
  line(s) {
    const [k, a, b, ...r] = s.split(' ');
    if (k === 'state') { this.on = a === 'on'; this.emit({ t: 'state', bt: this.on, note: this.on ? '' : 'Bluetooth is off or missing' }); }
    else if (k === 'found') { if (/^[0-9A-F:]{17}$/.test(a)) this.emit({ t: 'found', via: 'bt', addr: a, paired: b === '1', name: r.join(' ').slice(0, 60) }); }
    else if (k === 'open') { this.emit({ t: 'open', conn: 'b' + a, addr: b, via: 'bt', out: r[0] === 'out' }); if (r[0] === 'out') { this.dial.get(b)?.[0](true); this.dial.delete(b); } }
    else if (k === 'fail') { this.dial.get(a)?.[1](new Error('That device did not answer.')); this.dial.delete(a); }
    else if (k === 'data') this.emit({ t: 'data', conn: 'b' + a, data: b });
    else if (k === 'closed') { this.emit({ t: 'closed', conn: 'b' + a }); for (const x of this.wait.get(a) || []) x[1](new Error('closed')); this.wait.delete(a); }
    else if (k === 'sent' || k === 'lost') { const x = this.wait.get(a)?.shift(); if (x) k === 'sent' ? x[0](true) : x[1](new Error('closed')); }
    else if (k === 'scanned') { this.scanDone?.(); this.scanDone = null; }
  }
  put(s) { if (!this.p) throw new Error('Bluetooth is not available.'); this.p.stdin.write(s + '\n'); }
  async scan() {
    if (!this.on) return;
    if (process.platform === 'linux') { // BlueZ comes with bluetoothctl
      const run = (a, ms) => new Promise((ok) => execFile('bluetoothctl', a, { timeout: ms }, (e, o) => ok(String(o || '')))), list = async (a, paired) => { for (const m of (await run(a, 5000)).matchAll(/^Device ([0-9A-F:]{17}) (.*)$/gm)) this.emit({ t: 'found', via: 'bt', addr: m[1], name: m[2].slice(0, 60), paired }); };
      await list(['devices', 'Paired'], true); await run(['--timeout', '12', 'scan', 'on'], 15000); return list(['devices'], false);
    }
    return new Promise((ok) => { this.scanDone = ok; this.put('scan'); setTimeout(ok, 25000); });
  }
  connect(addr) { return new Promise((ok, no) => { this.dial.set(addr, [ok, no]); this.put('connect ' + addr); setTimeout(() => this.dial.delete(addr) && no(new Error('That device did not answer.')), 25000); }); }
  send(conn, data) { const id = conn.slice(1); return new Promise((ok, no) => { if (!this.wait.has(id)) this.wait.set(id, []); this.wait.get(id).push([ok, no]); this.put('send ' + id + ' ' + data); }); }
  close(conn) { this.put('close ' + conn.slice(1)); }
  stop() { const p = this.p; this.p = null; p?.kill(); }
}
