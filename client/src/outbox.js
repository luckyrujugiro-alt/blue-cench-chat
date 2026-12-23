// Messages waiting to be sent. They survive a closed tab and go out in order when the connection returns.
import { api, uploadFile, kv } from './api.js';
import { app, bus, toast } from './state.js';

let list = null, busy = false, retry = 0;
const key = () => 'outbox:' + app.me.id;
export async function outbox() { if (!list || list.uid !== app.me.id) { list = (await kv.get(key())) || []; list.uid = app.me.id; } return list; }
export const pendingFor = (convId) => (list || []).filter((x) => x.convId === convId);
const save = () => { kv.set(key(), [...list]); bus.emit('outbox'); };
export async function queue(item) {
  await outbox();
  list.push({ clientId: Date.now().toString(36) + Math.random().toString(36).slice(2, 10), at: Date.now(), state: 'wait', ...item });
  save(); flush();
}
export async function retryItem(id) { const x = list.find((i) => i.clientId === id); if (x) { x.state = 'wait'; delete x.error; save(); flush(); } }
export async function dropItem(id) { const i = list.findIndex((x) => x.clientId === id); if (i >= 0) { list.splice(i, 1); save(); } }
export async function flush() {
  if (busy || !app.me) return;
  busy = true; clearTimeout(retry);
  try {
    await outbox();
    for (;;) {
      const x = list.find((i) => i.state !== 'failed');
      if (!x) break;
      try {
        x.state = 'sending';
        if (x.poster && !x.posterId) { x.posterId = (await uploadFile(x.poster, { w: x.w, h: x.h })).id; save(); }
        if (x.blob && !x.mediaId) { x.mediaId = (await uploadFile(x.blob, { kind: x.kind === 'voice' ? 'audio' : x.kind, w: x.w, h: x.h, dur: x.dur, name: x.name }, (p) => { x.progress = p; bus.emit('outbox'); })).id; save(); }
        const m = await api.send({ convId: x.convId, kind: x.kind, text: x.text, replyTo: x.replyTo?.id, clientId: x.clientId, lat: x.lat, lng: x.lng, ref: x.ref, announce: x.announce, fx: x.fx, once: x.once, card: x.card, media: x.mediaId ? { id: x.mediaId, poster: x.posterId, dur: x.dur, peaks: x.peaks } : undefined });
        list.splice(list.indexOf(x), 1);
        bus.emit('sent', m); save();
      } catch (e) {
        if (e.code === 'network' || e.code === 'rate_limited' || e.status >= 500) { x.state = 'wait'; bus.emit('outbox'); retry = setTimeout(flush, 5000); break; }
        x.state = 'failed'; x.error = e.message; save(); toast(e.message, 'error');
      }
    }
  } finally { busy = false; }
}
bus.on('hello', flush);
bus.on('loggedout', () => { list = null; });
