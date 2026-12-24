// Tests every rule through the real server over HTTP and WebSocket. BASE points at a clean test server.
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
const BASE = process.env.BASE || 'http://127.0.0.1:3111', H = { 'content-type': 'application/json', 'x-blue-cench': '1' };
export class U {
  async rpc(m, a = {}, h = {}) {
    const r = await fetch(BASE + '/rpc/' + m, { method: 'POST', headers: { ...H, ...(this.c ? { cookie: this.c } : {}), ...h }, body: JSON.stringify(a) });
    const sc = r.headers.get('set-cookie'); if (sc) { this.c = sc.split(';')[0]; this.cookieLine = sc; }
    const j = await r.json(); if (!j.ok) throw Object.assign(new Error(j.error.message), j.error, { status: r.status }); return j.data;
  }
  async up(buf, q = 'kind=image', type = 'image/png') {
    const r = await fetch(BASE + '/upload?' + q, { method: 'POST', headers: { 'x-blue-cench': '1', cookie: this.c, 'content-type': type }, body: buf });
    const j = await r.json(); if (!j.ok) throw Object.assign(new Error(j.error.message), j.error); return j.data;
  }
  get(id, h = {}) { return fetch(BASE + '/media/' + id, { headers: { cookie: this.c || '', ...h } }); }
  live(base = BASE) { return new Promise((ok, no) => { this.ev = []; this.ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: this.c } }); this.ws.on('message', (d) => { const e = JSON.parse(d); this.ev.push(e); if (e.t === 'hello') ok(this); }); this.ws.on('error', no); }); }
  async wait(f, ms = 4000) { const t = Date.now(); while (Date.now() - t < ms) { const e = this.ev.find(f); if (e) return e; await new Promise((r) => setTimeout(r, 25)); } throw new Error('event did not arrive: ' + f); }
}
const no = (p, code) => assert.rejects(p, (e) => { assert.equal(e.code, code, e.message); return true; });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const mk = async (n, x = {}) => { const u = new U(); const r = await u.rpc('signup', { username: n, name: n[0].toUpperCase() + n.slice(1), password: 'password-' + n, ...x }); u.id = r.me.id; u.me = r.me; u.codes = r.codes; return u; };
let ann, ben, cat, dan, eve;

test('accounts: first is founder, cookies are safe, wrong passwords fail', async () => {
  const gate = new U(); await no(gate.rpc('signup', { username: 'thief', password: 'password1' }, { 'x-forwarded-for': '9.9.9.9' }), 'forbidden');
  ann = await mk('ann'); ben = await mk('ben'); cat = await mk('cat'); dan = await mk('dan'); eve = await mk('eve');
  assert.equal(ann.me.role, 'founder'); assert.equal(ben.me.role, 'user'); assert.equal(ann.codes.length, 8);
  assert.match(ann.cookieLine, /HttpOnly; SameSite=Lax/);
  await no(mk('ben'), 'conflict'); await no(mk('x'), 'bad_request'); await no(mk('admin'), 'conflict');
  await no(new U().rpc('login', { username: 'ben', password: 'nope' }), 'unauthorized');
  await no(new U().rpc('login', { username: "ben' or '1'='1", password: 'x' }), 'unauthorized');
  await no(new U().rpc('me'), 'unauthorized');
  await no(new U().rpc('constructor'), 'not_found'); await no(ann.rpc('__proto__'), 'not_found');
  const b2 = new U(); await b2.rpc('login', { username: '@Ben', password: 'password-ben' });
  assert.equal((await ben.rpc('sessions')).items.length, 2);
});
test('requests from other sites are refused', async () => {
  await no(ben.rpc('me', {}, { origin: 'https://evil.example' }), 'forbidden');
  await no(ben.rpc('me', {}, { 'x-blue-cench': '' }), 'forbidden');
  await assert.rejects(new Promise((ok, no2) => { const w = new WebSocket(BASE.replace('http', 'ws') + '/ws', { headers: { cookie: ben.c, origin: 'https://evil.example' } }); w.on('open', ok); w.on('error', no2); }));
  const h = await fetch(BASE + '/'); assert.match(h.headers.get('content-security-policy'), /script-src 'self'/);
});
test('password reset with a recovery code works once and signs other devices out', async () => {
  const x = new U(); await no(x.rpc('resetPassword', { username: 'eve', code: 'wrong-code1', password: 'brand-new-1' }), 'bad_request');
  await x.rpc('resetPassword', { username: 'eve', code: eve.codes[0], password: 'brand-new-1' });
  await no(eve.rpc('me'), 'unauthorized'); eve.c = x.c;
  await no(new U().rpc('resetPassword', { username: 'eve', code: eve.codes[0], password: 'brand-new-2' }), 'bad_request');
  assert.equal((await eve.rpc('me')).codesLeft, 7);
  await new U().rpc('login', { username: 'eve', password: 'brand-new-1' });
});
test('search finds everyone who registered, by username and by name, and respects privacy', async () => {
  assert.deepEqual((await ben.rpc('search', { q: 'ann' })).users.map((u) => u.username), ['ann']);
  await dan.rpc('updateProfile', { name: 'Daniel Mugisha' });
  assert.equal((await ben.rpc('search', { q: 'mugi' })).users[0].username, 'dan');
  assert.equal((await ben.rpc('search', { q: '%' })).users.length, 0);
  await dan.rpc('setPrefs', { discoverable: false });
  assert.equal((await ben.rpc('search', { q: 'mugi' })).users.length, 0);
  assert.equal((await ben.rpc('search', { q: 'dan' })).users.length, 1); // the exact username still works
  await dan.rpc('setPrefs', { discoverable: true });
  await dan.rpc('block', { userId: ben.id }); assert.equal((await ben.rpc('search', { q: 'mugi' })).users.length, 0);
  await no(ben.rpc('user', { username: 'dan' }), 'not_found'); await dan.rpc('unblock', { userId: ben.id });
  await ben.rpc('addRecent', { q: 'ann', userId: ann.id }); assert.equal((await ben.rpc('recent')).items[0].user.username, 'ann');
  assert.ok((await ben.rpc('suggestions')).items.length >= 3);
});
test('follow, private accounts and counts', async () => {
  assert.deepEqual(await ben.rpc('follow', { userId: ann.id }), { relation: 'following', followers: 1 });
  await cat.rpc('updateProfile', { private: true });
  assert.equal((await ben.rpc('follow', { userId: cat.id })).relation, 'requested');
  const m = await cat.up(png, 'kind=image&w=1&h=1'), p = await cat.rpc('createPost', { media: [{ id: m.id }], caption: 'quiet #kigali @ann' });
  await no(ben.rpc('post', { id: p.id }), 'forbidden'); assert.equal((await ben.get(m.id)).status, 404);
  assert.equal((await cat.rpc('notifs', {})).items[0].pending, true);
  await cat.rpc('acceptFollow', { userId: ben.id });
  assert.equal((await ben.rpc('post', { id: p.id })).caption, 'quiet #kigali @ann'); assert.equal((await ben.get(m.id)).status, 200);
  assert.equal((await new U().get(m.id)).status, 401);
  assert.equal((await ben.rpc('user', { username: 'cat' })).followers, 1);
  assert.equal((await ben.rpc('unfollow', { userId: cat.id })).followers, 0);
});
test('posts: like, comment, reply, save, tag, edit, delete', async () => {
  const m = await ann.up(png), p = await ann.rpc('createPost', { media: [{ id: m.id, filter: 'aqua' }], caption: 'Hello #Kigali' });
  assert.deepEqual((await ben.rpc('feed', {})).items.map((x) => x.id), [p.id]);
  await ben.rpc('like', { id: p.id }); assert.equal((await ben.rpc('like', { id: p.id })).likes, 1);
  const c = await ben.rpc('addComment', { postId: p.id, text: 'nice @cat' }); await ann.rpc('addComment', { postId: p.id, text: 'thanks', parent: c.id });
  const v = await ann.rpc('post', { id: p.id }); assert.equal(v.comments, 2); assert.equal(v.likes, 1);
  assert.equal((await ann.rpc('comments', { postId: p.id })).items[0].replies, 1);
  assert.equal((await dan.rpc('tag', { tag: 'kigali' })).count, 1);
  await ben.rpc('save', { id: p.id }); assert.equal((await ben.rpc('saved', {})).items.length, 1);
  await no(ben.rpc('editPost', { id: p.id, caption: 'x' }), 'forbidden'); await no(ben.rpc('deletePost', { id: p.id }), 'forbidden');
  await ben.rpc('deleteComment', { id: c.id }); assert.equal((await ann.rpc('post', { id: p.id })).comments, 0);
  assert.equal((await ben.rpc('unlike', { id: p.id })).likes, 0);
  assert.equal((await ben.rpc('explore', {})).items.length, 1);
  await ann.rpc('deletePost', { id: p.id }); await no(ben.rpc('post', { id: p.id }), 'not_found');
});
test('stories, views, highlights and notes', async () => {
  const s = await ann.rpc('createStory', { text: 'Morning', bg: 'g3' });
  assert.equal((await ben.rpc('storiesTray')).items[0].unseen, true); await ben.rpc('viewStory', { id: s.id }); assert.equal((await ben.rpc('storiesTray')).items[0].unseen, false);
  assert.equal((await ann.rpc('storyViewers', { id: s.id })).items[0].user.username, 'ben'); await no(ben.rpc('storyViewers', { id: s.id }), 'forbidden');
  const h = await ann.rpc('createHighlight', { title: 'Days', storyIds: [s.id] }); assert.equal((await ben.rpc('highlight', { id: h.id })).items.length, 1);
  await ann.rpc('setNote', { text: 'at the lake' }); assert.equal((await ben.rpc('notes')).items[0].text, 'at the lake');
});
let dm;
test('private messages: live, receipts, reply, edit, react, delete, retry', async () => {
  await ann.live(); await ben.live();
  const m = await ann.rpc('send', { userId: ben.id, text: 'Hi Ben', clientId: 'a1' }); dm = m.convId;
  assert.equal((await ben.wait((e) => e.t === 'msg')).msg.text, 'Hi Ben');
  assert.equal((await ann.rpc('send', { userId: ben.id, text: 'Hi Ben', clientId: 'a1' })).id, m.id); // retry, no duplicate
  assert.equal((await ben.rpc('convs')).items[0].unread, 1);
  await ben.rpc('delivered', {}); await ann.wait((e) => e.t === 'dlv' && e.id === m.id);
  await ben.rpc('markRead', { convId: dm, id: m.id }); await ann.wait((e) => e.t === 'read' && e.id === m.id); assert.equal((await ben.rpc('convs')).items[0].unread, 0);
  const r = await ben.rpc('send', { convId: dm, text: 'Hello *Ann*', replyTo: m.id }); assert.equal(r.reply.text, 'Hi Ben');
  await no(ann.rpc('editMessage', { id: r.id, text: 'hack' }), 'forbidden');
  assert.ok((await ben.rpc('editMessage', { id: r.id, text: 'Hello Ann!' })).edited); await ann.wait((e) => e.t === 'msgup' && e.msg.text === 'Hello Ann!');
  await ann.rpc('react', { id: r.id, emoji: '❤️' }); await ben.wait((e) => e.t === 'msgup' && e.msg.reactions[0]?.emoji === '❤️'); await no(ann.rpc('react', { id: r.id, emoji: '<b>' }), 'bad_request');
  assert.equal((await ann.rpc('searchMessages', { convId: dm, q: 'hello' })).items.length, 1);
  await no(cat.rpc('messages', { convId: dm }), 'not_found'); await no(cat.rpc('message', { id: m.id }), 'not_found'); await no(cat.rpc('react', { id: m.id, emoji: '👍' }), 'not_found'); await no(cat.rpc('send', { convId: dm, text: 'x' }), 'not_found');
  await ann.rpc('deleteMessage', { id: r.id }); assert.equal((await ann.rpc('messages', { convId: dm })).items.length, 1); assert.equal((await ben.rpc('messages', { convId: dm })).items.length, 2);
  await no(ann.rpc('deleteMessage', { id: r.id, forAll: true }), 'forbidden'); await ben.rpc('deleteMessage', { id: r.id, forAll: true });
  assert.equal((await ben.rpc('messages', { convId: dm })).items[1].deleted, true);
  ann.ws.send(JSON.stringify({ t: 'typing', conv: dm })); await ben.wait((e) => e.t === 'typing' && e.uid === ann.id);
});
test('receipts and last seen can be switched off', async () => {
  await ben.rpc('setPrefs', { receipts: false, lastSeen: 'none' });
  const m = await ann.rpc('send', { convId: dm, text: 'seen?' }); await ben.rpc('markRead', { convId: dm, id: m.id });
  const o = (await ann.rpc('conv', { id: dm })).members.find((x) => x.id === ben.id); assert.equal(o.read, 0); assert.equal(o.delivered, m.id); assert.equal(o.online, undefined);
  await ben.rpc('setPrefs', { receipts: true, lastSeen: 'all' }); assert.equal((await ann.rpc('conv', { id: dm })).members.find((x) => x.id === ben.id).online, true);
});
test('files in a chat can only be opened by its members, and support seeking', async () => {
  const wav = Buffer.concat([Buffer.from('RIFF\x24\x10\0\0WAVEfmt ', 'latin1'), Buffer.alloc(4000, 7)]);
  const a = await ann.up(wav, 'kind=audio&dur=2.5', 'audio/wav'); const m = await ann.rpc('send', { convId: dm, kind: 'voice', media: { id: a.id, dur: 2.5, peaks: [1, 50, 999] } });
  assert.deepEqual(m.data.peaks, [1, 50, 100]); assert.equal((await ben.get(a.id)).status, 200); assert.equal((await cat.get(a.id)).status, 404);
  const r = await ben.get(a.id, { range: 'bytes=0-3' }); assert.equal(r.status, 206); assert.equal(await r.text(), 'RIFF');
  await no(ann.up(Buffer.from('<script>'), 'kind=image'), 'bad_request');
  const h = await ann.up(Buffer.from('<script>alert(1)</script>'), 'kind=file&name=a.html', 'text/html'); await ann.rpc('send', { convId: dm, kind: 'file', media: { id: h.id } });
  const f = await ben.get(h.id); assert.match(f.headers.get('content-disposition'), /^attachment/); assert.equal(f.headers.get('content-type'), 'application/octet-stream');
  await no(ben.rpc('send', { convId: dm, kind: 'file', media: { id: h.id } }), 'bad_request'); // someone else's upload
  await ann.rpc('deleteMessage', { id: m.id, forAll: true }); assert.equal((await ben.get(a.id)).status, 404);
});
let g;
test('groups: roles, permissions, invite link, leaving', async () => {
  g = (await ann.rpc('createGroup', { title: 'Hikers', members: [ben.id, cat.id] })).id;
  assert.equal((await cat.rpc('convs')).items[0].title, 'Hikers');
  await no(dan.rpc('conv', { id: g }), 'not_found'); await no(ben.rpc('addMembers', { id: g, members: [dan.id] }), 'forbidden'); await no(ben.rpc('updateGroup', { id: g, title: 'Mine' }), 'forbidden');
  await no(ben.rpc('setRole', { id: g, userId: ben.id, role: 'owner' }), 'not_found'); await no(ben.rpc('removeMember', { id: g, userId: cat.id }), 'forbidden'); await no(ben.rpc('inviteLink', { id: g }), 'forbidden');
  await ann.rpc('setRole', { id: g, userId: ben.id, role: 'moderator' });
  const cm = await cat.rpc('send', { convId: g, text: 'spam' }); await ben.rpc('deleteMessage', { id: cm.id, forAll: true }); // a moderator can
  await no(ben.rpc('setRole', { id: g, userId: cat.id, role: 'admin' }), 'forbidden');
  await ann.rpc('setRole', { id: g, userId: ben.id, role: 'admin' }); await ben.rpc('updateGroup', { id: g, title: 'Kigali hikers', about: 'Sundays' }); await no(ben.rpc('removeMember', { id: g, userId: ann.id }), 'forbidden');
  await ann.rpc('updateGroup', { id: g, perms: { send: 'admins' } }); await no(cat.rpc('send', { convId: g, text: 'hello?' }), 'forbidden'); await ben.rpc('send', { convId: g, text: 'news @cat' });
  await new Promise((r) => setTimeout(r, 150)); assert.equal((await cat.rpc('notifs', {})).items[0].type, 'gmention'); await ann.rpc('updateGroup', { id: g, perms: { send: 'all' } });
  const { invite } = await ann.rpc('inviteLink', { id: g }); assert.equal((await dan.rpc('invite', { code: invite })).title, 'Kigali hikers'); await dan.rpc('joinGroup', { code: invite });
  assert.equal((await dan.rpc('messages', { convId: g })).items.filter((m) => m.text === 'news @cat').length, 0); // no history from before joining
  await ann.rpc('inviteLink', { id: g, reset: true }); await no(eve.rpc('joinGroup', { code: invite }), 'not_found');
  const pin = await ann.rpc('send', { convId: g, text: 'Meet at 8' }); await no(cat.rpc('pinMessage', { id: pin.id, on: true }), 'forbidden'); await ben.rpc('pinMessage', { id: pin.id, on: true }); assert.equal((await dan.rpc('conv', { id: g })).pins[0].text, 'Meet at 8');
  await dan.rpc('forward', { id: pin.id, to: [g] }); assert.equal((await ann.rpc('messages', { convId: g })).items.at(-1).data.fwd, true);
  await ann.rpc('leaveGroup', { id: g }); assert.equal((await ben.rpc('conv', { id: g })).role, 'owner'); await no(ann.rpc('messages', { convId: g }), 'not_found');
  await ben.rpc('removeMember', { id: g, userId: dan.id }); await no(dan.rpc('send', { convId: g, text: 'x' }), 'not_found');
  await cat.rpc('setConv', { id: g, mute: 'always', pinned: true, look: { wall: 'w3', accent: '#ff0000', shape: 'soft', evil: 1 } }); const v = await cat.rpc('conv', { id: g }); assert.ok(v.muted); assert.deepEqual(v.look, { wall: 'w3', accent: '#ff0000', shape: 'soft' });
});
test('blocking and message limits', async () => {
  await ben.rpc('block', { userId: ann.id }); await no(ann.rpc('send', { convId: dm, text: 'x' }), 'forbidden'); await no(ann.rpc('startCall', { convId: dm, kind: 'audio', peer: 'p' }), 'forbidden'); await ben.rpc('unblock', { userId: ann.id });
  await eve.rpc('setPrefs', { whoMessage: 'following', whoCall: 'following', whoGroup: 'following' }); await no(dan.rpc('send', { userId: eve.id, text: 'hi' }), 'forbidden');
  assert.equal((await dan.rpc('createGroup', { title: 'x', members: [eve.id] })).skipped, 1);
  await eve.rpc('follow', { userId: dan.id }); await dan.rpc('send', { userId: eve.id, text: 'hi' });
});
test('calls: ring, answer, signals only inside the call, history, decline, busy, missed', async () => {
  ann.ev = []; ben.ev = []; await cat.live();
  const c = await ann.rpc('startCall', { convId: dm, kind: 'video', peer: 'pa', cam: true });
  assert.equal((await ben.wait((e) => e.t === 'call')).call.parties.find((p) => p.user.id === ben.id).state, 'ringing'); await no(cat.rpc('joinCall', { id: c.id, peer: 'pc' }), 'not_found');
  cat.ws.send(JSON.stringify({ t: 'sig', call: c.id, to: ben.id, from: 'x', data: { bad: 1 } }));
  await ben.rpc('joinCall', { id: c.id, peer: 'pb' }); await ann.wait((e) => e.t === 'call' && e.call.status === 'active');
  ann.ws.send(JSON.stringify({ t: 'sig', call: c.id, to: ben.id, peer: 'pb', from: 'pa', data: { sdp: 'v=0' } })); assert.equal((await ben.wait((e) => e.t === 'sig')).data.sdp, 'v=0'); assert.ok(!ben.ev.some((e) => e.data?.bad));
  assert.equal((await cat.rpc('startCall', { userId: ben.id, kind: 'audio', peer: 'pc' })).status, 'ringing'); await cat.wait((e) => e.t === 'call' && e.call.status === 'busy');
  await ann.rpc('leaveCall', { id: c.id, peer: 'other-tab' }); assert.equal((await ben.rpc('activeCalls')).items.length, 1); // another tab cannot hang up
  await ann.rpc('leaveCall', { id: c.id, peer: 'pa' }); await ben.wait((e) => e.t === 'call' && e.call.status === 'ended');
  assert.equal((await ben.rpc('messages', { convId: dm })).items.at(-1).data.status, 'ended');
  const d = await ann.rpc('startCall', { convId: dm, kind: 'audio', peer: 'pa' }); await ben.rpc('declineCall', { id: d.id }); await ann.wait((e) => e.t === 'call' && e.call.id === d.id && e.call.status === 'declined');
  const m = await ann.rpc('startCall', { convId: dm, kind: 'audio', peer: 'pa' }); await ann.rpc('leaveCall', { id: m.id, peer: 'pa' });
  const h = (await ben.rpc('callHistory', {})).items; assert.equal(h[0].status, 'cancelled'); assert.equal(h[0].state, 'missed'); assert.equal(h.find((x) => x.id === c.id).status, 'ended');
  if (process.env.SHORT_RING) { const r = await ann.rpc('startCall', { convId: dm, kind: 'audio', peer: 'pa' }); await ann.wait((e) => e.t === 'call' && e.call.id === r.id && e.call.status === 'missed', 9000); }
});
test('reports and founder tools need the right role, and are logged', async () => {
  const m = await ben.rpc('send', { convId: dm, text: 'rude words' }); await ann.rpc('report', { kind: 'message', id: m.id, reason: 'Rude' }); await no(cat.rpc('report', { kind: 'message', id: m.id }), 'not_found');
  for (const x of ['adminStats', 'adminUsers', 'reports', 'auditLog']) await no(ben.rpc(x), 'forbidden');
  await ann.rpc('adminSetRole', { userId: cat.id, role: 'moderator' }); const [r] = (await cat.rpc('reports')).items; assert.match(r.preview, /rude words/); await no(cat.rpc('adminStats'), 'forbidden'); await no(cat.rpc('adminSetRole', { userId: ben.id, role: 'founder' }), 'forbidden'); await no(cat.rpc('adminBan', { userId: ann.id, on: true }), 'forbidden');
  await cat.rpc('resolveReport', { id: r.id, remove: true }); assert.equal((await ann.rpc('message', { id: m.id })).deleted, true);
  await cat.rpc('adminBan', { userId: dan.id, on: true }); await no(dan.rpc('me'), 'unauthorized'); await no(new U().rpc('login', { username: 'dan', password: 'password-dan' }), 'forbidden');
  assert.equal((await ann.rpc('auditLog', {})).items[0].action, 'Suspended'); const s = await ann.rpc('adminStats'); assert.equal(s.stats.users, 5); assert.equal(s.series.users.at(-1), 5);
  await cat.rpc('adminBan', { userId: dan.id, on: false });
});
test('deleting an account removes its data', async () => {
  const x = new U(); await x.rpc('login', { username: 'dan', password: 'password-dan' }); await no(x.rpc('deleteAccount', { password: 'nope' }), 'bad_request'); await x.rpc('deleteAccount', { password: 'password-dan' });
  await no(ben.rpc('user', { username: 'dan' }), 'not_found'); assert.equal((await eve.rpc('me')).following, 0); await no(ann.rpc('deleteAccount', { password: 'password-ann' }), 'forbidden');
  for (const u of [ann, ben, cat]) u.ws?.close();
});
test('second round: archive, audiences, covers, notes, story reactions, public groups, products, promotions, rewards', async () => {
  const [a, b, c] = [await mk('fay'), await mk('gus'), await mk('hal')], pic = async (u) => ({ id: (await u.up(png)).id });
  const t = await a.rpc('createPost', { caption: 'Only words today #lake' }); assert.deepEqual(t.media, []); await no(a.rpc('createPost', {}), 'bad_request');
  const p = await a.rpc('createPost', { caption: 'secret plan', audience: 'followers' }); await no(b.rpc('post', { id: p.id }), 'forbidden'); assert.equal((await b.rpc('explore', { q: 'secret' })).items.length, 0); assert.equal((await b.rpc('explore', { q: 'word' })).items.length, 1);
  await b.rpc('follow', { userId: a.id }); assert.equal((await b.rpc('feed', {})).items.length, 2); await b.rpc('viewed', { ids: [p.id, t.id] }); await b.rpc('viewed', { ids: [p.id] }); assert.equal((await a.rpc('post', { id: p.id })).views, 1); assert.equal((await b.rpc('post', { id: p.id })).views, null);
  await a.rpc('updateProfile', { cover: (await pic(a)).id }); await b.rpc('user', { username: 'fay' }); const s = await a.rpc('myStats'); assert.equal(s.series.visits.at(-1), 1); assert.equal(s.total.views, 2); assert.equal(s.series.followers.at(-1), 1);
  await a.rpc('setNote', { text: 'hello', audience: 'mutual' }); assert.equal((await b.rpc('notes')).items.length, 0); await a.rpc('follow', { userId: b.id }); assert.equal((await b.rpc('notes')).items.length, 1); assert.equal((await b.rpc('send', { userId: a.id, kind: 'note', text: 'hi!' })).data.note, 'hello');
  const st = await a.rpc('createStory', { text: 'Sun' }), s2 = await a.rpc('createStory', { text: 'Moon' }); await b.rpc('reactStory', { id: st.id, emoji: '🔥' }); assert.equal((await a.rpc('storyViewers', { id: st.id })).items[0].react, '🔥'); await no(a.rpc('reactStory', { id: st.id, emoji: '🔥' }), 'bad_request');
  const h = await a.rpc('createHighlight', { title: 'x', storyIds: [st.id] }); await a.rpc('updateHighlight', { id: h.id, title: 'Sky', storyIds: [s2.id, st.id] }); assert.equal((await b.rpc('highlights', { userId: a.id })).items[0].count, 2); await no(b.rpc('updateHighlight', { id: h.id, title: 'z' }), 'forbidden');
  const g2 = (await a.rpc('createGroup', { title: 'Lake friends', members: [b.id] })).id; await no(c.rpc('joinGroup', { id: g2 }), 'not_found'); await no(b.rpc('updateGroup', { id: g2, public: true }), 'forbidden'); await a.rpc('updateGroup', { id: g2, public: true });
  assert.equal((await c.rpc('searchAll', { q: 'lake', kind: 'groups' })).items[0].id, g2); await c.rpc('joinGroup', { id: g2 }); await no(c.rpc('send', { convId: g2, text: 'x', announce: true }), 'forbidden'); assert.equal((await a.rpc('send', { convId: g2, text: 'Meeting', announce: true })).data.ann, true);
  await c.rpc('setConv', { id: g2, archived: true }); assert.equal((await c.rpc('convs')).items[0].archived, true); assert.equal((await c.rpc('badges')).messages, 0); assert.ok((await b.rpc('notifs', {})).items.some((n) => n.type === 'gadd'));
  await no(b.rpc('saveProduct', { title: 'x', media: [] }), 'forbidden'); await b.rpc('setBusiness', { on: true, category: 'Food', shop: 'https://shop.example' }); await no(b.rpc('setBusiness', { on: true, category: 'Food', shop: 'javascript:alert(1)' }), 'bad_request');
  const pr = await b.rpc('saveProduct', { title: 'Honey jar', price: '5,000 RWF', media: [await pic(b)] }); assert.equal((await c.rpc('products', { q: 'honey' })).items[0].id, pr.id); await no(c.rpc('requestAd', { product: pr.id }), 'forbidden');
  await b.rpc('requestAd', { product: pr.id, days: 3 }); assert.equal(await c.rpc('ad'), null); const [ad] = (await ann.rpc('adQueue')).items; await no(b.rpc('reviewAd', { id: ad.id, ok: true }), 'forbidden'); await ann.rpc('reviewAd', { id: ad.id, ok: true });
  assert.equal((await c.rpc('ad')).title, 'Honey jar'); assert.equal(await b.rpc('ad'), null); await c.rpc('adEvent', { id: ad.id, kind: 'view' }); await c.rpc('adEvent', { id: ad.id, kind: 'view' }); await b.rpc('adEvent', { id: ad.id, kind: 'click' }); const m = (await b.rpc('myAds')).items[0]; assert.equal(m.views, 1); assert.equal(m.clicks, 0);
  const rw = (await a.rpc('rewards')).items; assert.equal(rw.find((x) => x.key === 'f10').now, 1); await no(a.rpc('claimReward', { key: 'f100' }), 'forbidden'); await no(a.rpc('claims'), 'forbidden');
  await ann.rpc('announce', { title: 'Welcome', body: 'Hello all' }); assert.equal((await a.rpc('announcements')).items.length, 1); await a.rpc('seenAnnouncements'); assert.equal((await a.rpc('announcements')).items.length, 0); await no(a.rpc('announce', { title: 'x', body: 'y' }), 'forbidden');
  await a.rpc('setPrefs', { alerts: { likes: false } }); await b.rpc('like', { id: t.id }); assert.ok(!(await a.rpc('notifs', {})).items.some((n) => n.type === 'like'));
});
test('version 4: ticks, Cench numbers, birthday, Pro, gifts, songs, styles, large file set-up', async () => {
  const pip = new U(); await no(pip.rpc('checkBirthday', { born: `${new Date().getFullYear() - 10}-01-01` }), 'forbidden'); await no(pip.rpc('checkBirthday', { born: '2001-02-30' }), 'bad_request'); assert.equal((await pip.rpc('checkName', { username: 'ann' })).ok, false); assert.equal((await pip.rpc('checkName', { username: 'brandnew' })).ok, true); await no(mk('kid', { born: `${new Date().getFullYear() - 5}-05-05` }), 'forbidden');
  const [a, b] = [await mk('ivy', { born: '2000-05-17', source: 'lucky' }), await mk('jon', { source: 'nonsense' })]; assert.match(a.me.num, /^[2-9]\d{8}$/); assert.notEqual(a.me.num, b.me.num); assert.equal((await b.rpc('dial', { num: a.me.num.replace(/(...)/g, '$1 ') })).id, a.id); await no(b.rpc('dial', { num: '100' }), 'not_found'); await new U().rpc('login', { username: a.me.num, password: 'password-ivy' });
  assert.equal((await b.rpc('user', { username: 'ivy' })).num, undefined); assert.equal((await b.rpc('user', { username: 'ivy' })).born, undefined); assert.equal(ann.me.verified, 'gold');
  await no(a.rpc('adminVerify', { userId: b.id, on: true }), 'forbidden'); await ann.rpc('adminVerify', { userId: a.id, on: true }); assert.equal((await b.rpc('user', { username: 'ivy' })).verified, true); assert.ok((await a.rpc('notifs', {})).items.some((n) => n.type === 'tick')); assert.equal((await b.rpc('suggestions')).items.slice(0, 2).some((u) => u.id === a.id && u.featured), true);
  await ann.rpc('adminGold', { userId: b.id, on: true }); assert.equal((await a.rpc('user', { username: 'jon' })).verified, 'gold'); await ann.rpc('adminGold', { userId: b.id, on: false }); assert.equal((await a.rpc('user', { username: 'jon' })).verified, false); await no(ann.rpc('adminGold', { userId: ann.id, on: false }), 'forbidden');
  // 100 real followers switch the blue tick on by themselves. Nobody's count is ever set by hand.
  if (process.env.HUNDRED) { const fans = []; for (let i = 0; i < 100; i++) { const f = await mk('fan' + i); await f.rpc('createPost', { caption: 'hi' }); await f.rpc('follow', { userId: b.id }); fans.push(f); } const j = await a.rpc('user', { username: 'jon' }); assert.equal(j.followers, 100); assert.equal(j.verified, true); }
  await no(a.rpc('askPro', { months: 1 }), 'bad_request'); await no(a.rpc('setPro', { on: true, price: 1, how: 'x' }), 'forbidden'); await ann.rpc('setPro', { on: true, price: 2000, currency: 'rwf', how: 'Mobile money' }); await a.rpc('askPro', { months: 3, note: 'Ivy' }); const [r] = (await ann.rpc('proQueue')).items; assert.equal(r.amount, 6000); assert.equal((await a.rpc('me')).pro, false); await no(a.rpc('settlePro', { id: r.id, ok: true }), 'forbidden'); await ann.rpc('settlePro', { id: r.id, ok: true }); assert.equal((await a.rpc('me')).pro, true); await no(ann.rpc('settlePro', { id: r.id, ok: true }), 'not_found'); const pp = await ann.rpc('adminPeople'); assert.equal(pp.money[0].total, 6000); assert.equal(pp.sources[0].source, 'lucky'); await no(a.rpc('adminPeople'), 'forbidden'); await no(a.rpc('adminExport'), 'forbidden');
  const m = await a.rpc('send', { userId: b.id, kind: 'gift', gift: 'rose', text: 'hi' }); assert.equal(m.data.gift, 'rose'); await no(a.rpc('send', { userId: b.id, kind: 'gift', gift: 'tick' }), 'bad_request'); await ann.rpc('send', { userId: b.id, kind: 'gift', gift: 'tick' }); assert.equal((await b.rpc('me')).verified, true);
  const st = await a.rpc('createStory', { text: 'x', style: { font: 'lobster', fx: 'snow', move: 'wave', color: 'red;}', stickers: [{ e: '🎄', x: 9, y: 0.5, s: 99 }, { e: '<b>', x: 0, y: 0 }] } }); assert.deepEqual(st.style, { font: 'lobster', fx: 'snow', move: 'wave', stickers: [{ e: '🎄', x: 1, y: 0.5, s: 4 }] });
  await no(a.rpc('createPost', { caption: 'x', song: { url: 'https://evil.example/a.mp3' } }), 'bad_request'); const wav = Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVEfmt '), Buffer.alloc(400)]), au = await a.up(wav, 'kind=audio', 'audio/wav'), p = await a.rpc('createPost', { caption: 'x', song: { media: au.id, title: 'Mine', start: 4, len: 15 } }); assert.equal(p.song.src, 'own'); assert.equal((await b.get(au.id)).status, 200);
  assert.equal((await a.rpc('updateProfile', { emoji: { e: '🦁', bg: 'g9' } })).avatar, 'e:g9:🦁'); await no(a.rpc('updateProfile', { emoji: { e: 'x', bg: 'g9' } }), 'bad_request');
  const d = await a.rpc('send', { userId: b.id, kind: 'drop', name: 'film.mkv', size: 3e10, mime: 'video/x' }); await Promise.all([a.live(), b.live(), eve.live()]); b.ws.send(JSON.stringify({ t: 'drop', to: a.id, msg: d.id, from: 'x', data: { k: 'want', off: 0 } })); assert.equal((await a.wait((e) => e.t === 'drop')).data.k, 'want'); a.ev = []; eve.ws.send(JSON.stringify({ t: 'drop', to: a.id, msg: d.id, from: 'x', data: { k: 'want' } })); await new Promise((ok) => setTimeout(ok, 400)); assert.ok(!a.ev.some((e) => e.t === 'drop')); for (const u of [a, b, eve]) u.ws.close();
});

test('version 4.1: cards and games, looking once, timers, later, saved, own notes, numbers, look, data', async () => {
  const a = await mk('studioa'), b = await mk('studiob'), c = await mk('studioc'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const { id } = await a.rpc('openDm', { userId: b.id }), get = async (u, m) => (await u.rpc('message', { id: m.id })), card = (u, x, conv = id) => u.rpc('send', { convId: conv, kind: 'card', card: x }), act = (u, m, v) => u.rpc('cardAct', { id: m.id, v });
  const p = await card(a, { type: 'poll', q: 'Lunch?', opts: ['Rice', 'Beans', 'Beans'] }); assert.equal(p.data.opts.length, 2); await act(a, p, [0]); await act(b, p, [0, 1]); let d = (await get(a, p)).data; assert.deepEqual([d.votes[a.id], d.votes[b.id]], [[0], [0]]);
  await no(card(a, { type: 'poll', q: 'One', opts: ['x'] }), 'bad_request'); await no(act(c, p, [0]), 'not_found'); await no(a.rpc('forward', { id: p.id, to: [id] }), 'bad_request');
  const l = await card(b, { type: 'list', q: 'Shop', items: ['Milk'] }); await act(a, l, { add: 'Bread' }); await act(b, l, { i: 1 }); d = (await get(a, l)).data; assert.equal(d.items[1].by, 'Studiob');
  const x = await card(a, { type: 'xo' }); await no(act(b, x, 0), 'bad_request'); for (const [u, i] of [[a, 0], [b, 3], [a, 1], [b, 4], [a, 2]]) await act(u, x, i); d = (await get(b, x)).data; assert.equal(d.win, 0); await no(act(b, x, 8), 'bad_request'); await act(b, x, 'again'); d = (await get(b, x)).data; assert.equal(d.p[0], b.id);
  const f = await card(a, { type: 'four' }); for (let i = 0; i < 3; i++) { await act(a, f, 0); await act(b, f, 1); } await act(a, f, 0); assert.equal((await get(a, f)).data.win, 0);
  const di = await card(a, { type: 'dice', n: 6, s: 6 }); assert.ok(di.data.got.length === 6 && di.data.got.every((n) => n >= 1 && n <= 6)); assert.equal((await card(a, { type: 'event', q: 'Match', when: Date.now() + 1e7 })).data.type, 'event'); await no(card(a, { type: 'event', q: 'Old', when: 5 }), 'bad_request');
  assert.equal((await a.rpc('send', { convId: id, text: 'yes', fx: 'hearts' })).data.fx, 'hearts'); assert.equal((await a.rpc('send', { convId: id, text: 'yes', fx: '<x>' })).data.fx, undefined);
  await a.rpc('later', { convId: id, text: 'planned hello', at: Date.now() + 300 }); assert.equal((await a.rpc('laters')).items.length, 1); await no(b.rpc('later', { convId: id, text: 'x', at: 5 }), 'bad_request'); await a.rpc('later', { convId: id, msgId: p.id, at: Date.now() + 300 });
  await wait(2600); assert.ok((await b.rpc('messages', { convId: id })).items.some((m) => m.text === 'planned hello')); assert.equal((await a.rpc('laters')).items.length, 0); assert.ok(JSON.stringify(await a.rpc('notifs')).includes('Lunch?'));
  await a.rpc('setTimer', { id, seconds: 2 }); const g = await a.rpc('send', { convId: id, text: 'gone soon' }); assert.ok(g.expires > Date.now()); await wait(4200); assert.ok(!(await b.rpc('messages', { convId: id })).items.some((m) => m.text === 'gone soon')); await a.rpc('setTimer', { id, seconds: 0 }); assert.equal((await a.rpc('send', { convId: id, text: 'stays' })).expires, 0);
  await b.rpc('star', { id: p.id, on: true }); assert.equal((await b.rpc('starred')).items.length, 1); assert.equal((await a.rpc('starred')).items.length, 0); await no(c.rpc('star', { id: p.id, on: true }), 'not_found');
  const s1 = await a.rpc('selfChat'), s2 = await a.rpc('selfChat'); assert.equal(s1.id, s2.id); await a.rpc('send', { convId: s1.id, text: 'mine' }); await no(b.rpc('messages', { convId: s1.id }), 'not_found');
  const st = await a.rpc('chatStats', { id, tz: 120 }); assert.ok(st.total > 8 && st.hours.length === 24 && st.streak === 1 && st.who.length === 2); assert.ok((await a.rpc('messageOn', { convId: id, at: 0 })).id);
  const me = await a.rpc('updateProfile', { deco: { frame: 'gold', name: 'fire', page: 'nope', mood: { e: '😎', t: ' at  school ' } } }); assert.deepEqual(me.deco, { frame: 'gold', name: 'fire', mood: { e: '😎', t: 'at school' } }); assert.equal((await b.rpc('user', { username: 'studioa' })).deco.frame, 'gold');
  await a.rpc('setPrefs', { quiet: { on: true, from: 1320, to: 420, tz: 120 } }); const my = await a.rpc('myData'); assert.ok(my.messages.some((m) => m.text === 'mine') && !JSON.stringify(my).includes('gone soon') && !/password|token|hash/i.test(Object.keys(my.account).join()));
  await b.rpc('report', { kind: 'idea', text: 'More games please', id: 'idea' });
});
test('the follower goal is a choice, the follower count is not', async () => {
  const f = ann; const me = await f.rpc('setPrefs', { goal: 150 }); assert.equal(me.prefs.goal, 150); const s = (await f.rpc('adminStats')).stats, u = await f.rpc('user', { username: me.username });
  assert.equal(u.founder, true); await f.rpc('updateProfile', { followers: 999, founder: false }); assert.equal((await f.rpc('user', { username: me.username })).followers, u.followers); assert.equal((await f.rpc('adminStats')).stats.mine, s.mine);
  const n = await mk('newfan'); await n.rpc('follow', { userId: me.id }); assert.equal((await f.rpc('adminStats')).stats.mine, s.mine + 1); assert.ok(!(await f.rpc('user', { username: 'newfan' })).founder);
});
test('version 4.4: Pro styles, trial, discounts, gifts, limits, links, longer stories, ending', async () => {
  const a = await mk('proa'), b = await mk('prob'), c = await mk('proc'); const set = (o) => ann.rpc('setPro', { on: true, price: 1000, currency: 'RWF', how: 'Mobile money', ...o });
  await set({ save3: 10, save12: 999, trial: 3 }); let p = await a.rpc('pro'); assert.deepEqual(p.plans.map((x) => x.price), [1000, 2700, 2400]); assert.equal(p.save12, 80); assert.equal(p.canTry, true); assert.equal(p.active, false); assert.equal((await ann.rpc('pro')).active, true); assert.equal((await b.rpc('user', { username: ann.me.username })).pro, true);
  // without Pro
  await no(a.rpc('updateProfile', { deco: { frame: 'aurora' } }), 'forbidden'); await no(a.rpc('updateProfile', { deco: { bub: 'gold' } }), 'forbidden'); await no(a.rpc('updateProfile', { links: [{ t: 'x', u: 'https://a.example' }] }), 'forbidden'); await no(a.rpc('createStory', { text: 'x', hours: 72 }), 'forbidden'); assert.equal((await a.rpc('updateProfile', { bio: 'x'.repeat(500) })).bio.length, 150); assert.equal((await a.rpc('updateProfile', { deco: { frame: 'gold' } })).deco.frame, 'gold');
  const f = (await a.rpc('me')).caps; assert.ok(f.file > 0 && f.video > 0);
  // the trial works once
  await a.rpc('tryPro'); const me = await a.rpc('me'); assert.equal(me.pro, true); assert.equal(Math.round((me.proUntil - Date.now()) / 864e5), 3); assert.equal(me.caps.file, f.file * 4); await no(a.rpc('tryPro'), 'forbidden'); assert.equal((await a.rpc('pro')).canTry, false);
  const w = await a.rpc('updateProfile', { bio: 'y'.repeat(500), deco: { frame: 'aurora', name: 'holo', bub: 'plasma', badge: 'spark', page: 'nebula' }, links: [{ t: '', u: 'https://www.shop.example/a' }, { t: 'x', u: '' }] }); assert.equal(w.bio.length, 400); assert.deepEqual(w.deco, { frame: 'aurora', name: 'holo', bub: 'plasma', badge: 'spark', page: 'nebula' }); assert.deepEqual(w.links, [{ t: 'shop.example', u: 'https://www.shop.example/a' }]); await no(a.rpc('updateProfile', { links: [{ t: 'x', u: 'javascript:alert(1)' }] }), 'bad_request'); await no(a.rpc('updateProfile', { deco: { frame: 'constructor' } }).then((r) => { assert.equal(r.deco.frame, undefined); throw Object.assign(new Error('ok'), { code: 'bad_request' }); }), 'bad_request');
  const st = await a.rpc('createStory', { text: 'long', hours: 72 }); assert.equal(st.expires - st.at, 72 * 3600000); const st2 = await a.rpc('createStory', { text: 'odd', hours: 9999 }); assert.equal(st2.expires - st2.at, 864e5);
  assert.equal((await b.rpc('user', { username: 'proa' })).links.length, 1); const m = await a.rpc('send', { userId: b.id, text: 'styled' }); assert.equal((await b.rpc('messages', { convId: m.convId })).items.at(-1).from.deco.bub, 'plasma');
  assert.equal((await a.rpc('pro')).onTrial, true);
  // a gift: b pays for c
  await no(b.rpc('askPro', { months: 3, note: 'B', username: 'nobodyhere' }), 'not_found'); await no(b.rpc('askPro', { months: 3, note: 'B', username: ann.me.username }), 'bad_request'); await b.rpc('askPro', { months: 3, note: 'B', username: '@ProC' }); const r = (await ann.rpc('proQueue')).items[0]; assert.equal(r.for, 'proc'); assert.equal(r.amount, 2700); assert.equal(r.num, b.me.num); await ann.rpc('settlePro', { id: r.id, ok: true }); assert.equal((await b.rpc('me')).pro, false); assert.equal((await c.rpc('me')).pro, true); assert.match((await c.rpc('notifs', {})).items.find((n) => n.type === 'pro').text, /3 months, a gift from Prob/); assert.equal((await b.rpc('pro')).history[0].status, 'paid');
  // a payment that did not arrive, and one taken back
  await b.rpc('askPro', { months: 1, note: 'B' }); await ann.rpc('settlePro', { id: (await ann.rpc('proQueue')).items[0].id, ok: false }); assert.equal((await b.rpc('me')).pro, false); assert.ok((await b.rpc('notifs', {})).items.some((n) => n.text === 'declined')); await b.rpc('askPro', { months: 1, note: 'B' }); assert.ok((await b.rpc('pro')).waiting); await b.rpc('stopAskPro'); assert.equal((await b.rpc('pro')).waiting, null);
  // paying by phone
  await no(set({ phone: '12345' }), 'bad_request'); await no(set({ phone: '0780000001', currency: 'USD' }), 'bad_request'); await set({ phone: '+250 780 000 001', payName: 'Test Name', how: '', price: 333, save3: 10 }); p = await b.rpc('pro'); assert.deepEqual([p.phone, p.payName, p.plans[1].price], ['0780000001', 'Test Name', 899]); assert.ok(p.plans.every((x) => Number.isInteger(x.price)));
  await set({ on: false, phone: '0780000001' }); assert.equal((await b.rpc('pro')).phone, ''); await set({ on: false }); assert.equal((await b.rpc('pro')).how, ''); assert.equal((await ann.rpc('pro')).how, 'Mobile money'); await no(b.rpc('tryPro'), 'bad_request'); await set({});
});
