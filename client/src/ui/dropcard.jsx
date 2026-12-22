// How files look in a chat, and the large file transfer inside a message.
import { useState, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, wsSend } from '../api.js';
import { app, bus, useBus, toast } from '../state.js';
import { cx } from './common.jsx';
import { D, fetchDrop, cancelDrop, dropMsg, hold, holds } from '../drop.js';
export const sizeText = (n) => (n >= 1e9 ? (n / 1e9).toFixed(n >= 1e10 ? 1 : 2) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1000)) + ' KB');
const T = [['PDF', '#e5344b', /pdf/], ['DOC', '#2b6fe0', /docx?|odt|rtf/], ['XLS', '#1f9d5b', /xlsx?|csv|ods/], ['PPT', '#e2682a', /pptx?|odp/], ['ZIP', '#d99a1c', /zip|rar|7z|tar|gz|iso/], ['VID', '#8a4bff', /mp4|mkv|mov|avi|webm/], ['IMG', '#17a4c4', /jpe?g|png|gif|webp|heic|svg|psd/], ['MUS', '#e0408f', /mp3|wav|m4a|flac|ogg|aac/], ['APP', '#30a46c', /apk|exe|msi|dmg|deb|ipa|appimage/], ['TXT', '#64748b', /txt|md|log|json|xml|html?|css|js|py|java|c|cpp/]];
export function FileIcon({ name = '' }) { const e = (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] || '').toLowerCase(), t = T.find((x) => new RegExp('^(' + x[2].source + ')$').test(e)); return <span class="fic" style={{ '--c': t?.[1] || '#64748b' }} aria-hidden="true"><i>{t && t[0] !== 'TXT' ? (['PDF', 'DOC', 'XLS', 'PPT', 'ZIP'].includes(t[0]) ? t[0] : e.slice(0, 4).toUpperCase()) : e.slice(0, 4).toUpperCase() || 'FILE'}</i></span>; }
const left = (d) => { const s = (d.size - d.done) / d.rate; return !isFinite(s) || s < 0 ? '' : s < 60 ? ', ' + Math.ceil(s) + ' s left' : s < 3600 ? ', ' + Math.ceil(s / 60) + ' min left' : ', ' + (s / 3600).toFixed(1) + ' h left'; };
export function DropCard({ id, f, mine, start, who }) {
  const [, t] = useState(0), pick = useRef(); useBus('drop:' + id, () => t((x) => x + 1));
  const d = D.get(String(id)) || {}, on = ['ask', 'on', 'wait', 'save'].includes(d.st), pct = d.size ? Math.min(100, (d.done / d.size) * 100) : 0;
  const again = (e) => { const x = e.target.files[0]; e.target.value = ''; if (!x) return; if (x.name.replace(/[\\/:*?"<>|]/g, '_') !== f.name || x.size !== f.size) return toast('Choose the same file: ' + f.name, 'error'); hold(id, x); t((n) => n + 1); };
  const line = d.st === 'on' ? sizeText(d.done) + ' of ' + sizeText(d.size) + (d.rate > 0 ? ', ' + sizeText(d.rate) + '/s' + left(d) : '') : d.st === 'ask' ? 'Connecting to ' + (who || 'the other device') : d.st === 'wait' ? 'Connection lost. It goes on by itself' : d.st === 'save' ? 'Saving' : d.st === 'done' ? (mine ? 'Received' : 'Saved in ' + (d.out || 'Downloads')) : mine ? (holds(id) ? 'Ready. Keep Blue Cench open until they have it' : 'Choose the file again so they can get it') : 'Straight from their device, no size limit';
  return <div class={cx('dropc', on && 'on')}><div class="dropc-h"><FileIcon name={f.name} /><span><b>{f.name}</b><small>{sizeText(f.size)}</small></span></div>
    {on && <div class="meter" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin="0" aria-valuemax="100"><i style={{ width: pct + '%' }} /></div>}<small class="dropc-l" aria-live="polite">{d.err || line}</small>
    {on ? <button type="button" class="btn ghost sm" onClick={() => cancelDrop(id)}>Stop</button> : mine ? !holds(id) && <><button type="button" class="btn ghost sm" onClick={() => pick.current.click()}>Choose the file</button><input ref={pick} type="file" hidden onChange={again} /></> : <button type="button" class="btn primary sm" onClick={start}><I n="download" s={16} /> {d.st === 'done' ? 'Get it again' : 'Download'}</button>}</div>;
}
// ---------- in online chats, the server passes the small set-up messages on ----------
const dev = Math.random().toString(36).slice(2, 10), ice = async () => { try { const r = await api.ice(); return { iceServers: r.iceServers }; } catch { return { iceServers: [] }; } }, peers = new Map();
const sayTo = (to, msg, peer) => (data) => wsSend({ t: 'drop', to, msg, from: dev, peer: peer ?? peers.get(msg + to) ?? '', data });
export const getDrop = (m) => { peers.delete(m.id + m.from.id); if (/BlueCenchApp/.test(navigator.userAgent) && !window.bcNative && m.data.size > 600e6) return toast('Open this chat in Chrome to get files this big, or use Nearby in the app.', 'error'); fetchDrop(m.id, m.data, sayTo(m.from.id, m.id), ice); };
export async function sendDrop(c, file, replyTo) { const m = await api.send({ convId: c.id, kind: 'drop', name: file.name, size: file.size, mime: file.type, replyTo: replyTo?.id, clientId: Date.now().toString(36) + Math.random().toString(36).slice(2, 10) }); hold(m.id, file); bus.emit('sent', m); }
const mineIds = new Map();
bus.on('evt', async (e) => {
  if (e.t !== 'drop' || !app.me || (e.peer && e.peer !== dev)) return; const k = e.msg + e.uid;
  if (e.data?.k !== 'want' && e.data?.k !== 'ice') peers.set(k, e.from); else if (e.data?.k === 'want') peers.set(k, e.from);
  let mine = mineIds.get(e.msg); if (mine === undefined) { mine = holds(e.msg) || (await api.message({ id: e.msg }).then((m) => m.from.id === app.me.id, () => false)); mineIds.set(e.msg, mine); }
  if (mine && !holds(e.msg) && e.data?.k === 'want') { setTimeout(() => sayTo(e.uid, e.msg, e.from)({ k: 'none' }), 700); return; } // another of my devices may have the file
  dropMsg(e.msg, e.uid + e.from, e.data, sayTo(e.uid, e.msg, e.from), ice, mine).catch((x) => console.error(x));
});
