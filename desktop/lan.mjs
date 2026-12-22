// Finds other Blue Cench devices on the same Wi-Fi or hotspot and carries bytes to them. No internet needed.
import dgram from 'node:dgram';
import net from 'node:net';
import os from 'node:os';
export const LAN_PORT = 47474;
export function broadcasts() {
  const out = new Set(['255.255.255.255']);
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) { const ip = a.address.split('.').map(Number), m = a.netmask.split('.').map(Number); out.add(ip.map((x, i) => (x & m[i]) | (~m[i] & 255)).join('.')); }
  return [...out];
}
export class Lan {
  constructor(emit, { port = LAN_PORT, targets } = {}) { Object.assign(this, { emit, port, targets, conns: new Map(), n: 0 }); }
  async start({ name, id }) {
    this.stop();
    this.tcp = net.createServer((s) => this.take(s, s.remoteAddress.replace('::ffff:', ''), false)); this.tcp.maxConnections = 64; this.tcp.on('error', () => {});
    await new Promise((ok) => this.tcp.listen(0, '0.0.0.0', ok));
    const me = Buffer.from(JSON.stringify({ bc: 1, k: 'dev', n: name, id, p: this.tcp.address().port }));
    this.udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.udp.on('error', () => {});
    this.udp.on('message', (b, r) => {
      if (b.length > 1000) return; let m; try { m = JSON.parse(b); } catch { return; } if (m?.bc !== 1) return;
      const port = Number(m.p) | 0; if (port < 1 || port > 65535) return;
      if (m.k === 'server') this.emit({ t: 'server', name: String(m.n || '').slice(0, 60), url: `http${m.s ? 's' : ''}://${r.address}:${port}` });
      else if (m.k === 'dev' && m.id !== id && m.q) this.udp?.send(me, this.port, r.address, () => {}); // an iPhone cannot hear a broadcast, so answer it
      if (m.k === 'dev' && m.id !== id) this.emit({ t: 'found', via: 'wifi', addr: `${r.address}:${port}`, name: String(m.n || '').slice(0, 40), id: String(m.id || '').slice(0, 24) });
    });
    const ok = await new Promise((res) => { this.udp.once('error', () => res(false)); this.udp.bind(this.port, () => { try { this.udp.setBroadcast(true); } catch {} res(true); }); });
    const say = () => { for (const t of this.targets || broadcasts()) this.udp?.send(me, this.port, t, () => {}); };
    this.say = say; if (ok) { say(); this.timer = setInterval(say, 3000); }
    return ok;
  }
  take(s, addr, out) {
    const id = 'w' + ++this.n; this.conns.set(id, s); s.setNoDelay(true); s.setKeepAlive(true, 15000);
    this.emit({ t: 'open', conn: id, addr, via: 'wifi', out });
    s.on('data', (d) => this.emit({ t: 'data', conn: id, data: d.toString('base64') })); s.on('error', () => {});
    s.on('close', () => { if (this.conns.delete(id)) this.emit({ t: 'closed', conn: id }); });
    return id;
  }
  connect(addr) { const i = addr.lastIndexOf(':'), s = net.connect({ host: addr.slice(0, i), port: +addr.slice(i + 1) }); return new Promise((ok, no) => { s.setTimeout(6000, () => s.destroy(new Error('timeout'))); s.once('error', () => no(new Error('That device did not answer.'))); s.once('connect', () => { s.setTimeout(0); this.take(s, addr, true); ok(true); }); }); }
  send(conn, data) { const s = this.conns.get(conn); if (!s) return Promise.reject(new Error('closed')); return new Promise((ok, no) => s.write(Buffer.from(data, 'base64'), (e) => (e ? no(e) : ok(true)))); }
  close(conn) { this.conns.get(conn)?.destroy(); }
  stop() { clearInterval(this.timer); this.udp?.close(); this.tcp?.close(); for (const s of this.conns.values()) s.destroy(); this.udp = this.tcp = null; }
}
