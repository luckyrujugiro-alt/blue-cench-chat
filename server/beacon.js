// Tells phones and computers on the same Wi-Fi where this Blue Cench is, so nobody has to type an address.
// It says only the name and the port. Turn it off with LAN_BEACON=0.
import dgram from 'node:dgram';
import { broadcasts, LAN_PORT } from '../desktop/lan.mjs';
export function beacon({ port, secure, name }) {
  if (process.env.LAN_BEACON === '0') return () => {};
  const s = dgram.createSocket('udp4'), msg = Buffer.from(JSON.stringify({ bc: 1, k: 'server', n: name, p: port, s: secure ? 1 : 0 }));
  s.on('error', () => {}); let t;
  s.bind(0, () => { try { s.setBroadcast(true); } catch {} const say = () => { for (const a of process.env.BEACON_TO ? [process.env.BEACON_TO] : broadcasts()) s.send(msg, LAN_PORT, a, () => {}); }; say(); t = setInterval(say, 4000); t.unref(); });
  s.unref(); return () => { clearInterval(t); try { s.close(); } catch {} };
}
