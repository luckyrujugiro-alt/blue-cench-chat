import { useState, useRef } from 'preact/hooks';
import { I } from '../lib/icons.jsx';
import { api, uploadImage } from '../api.js';
import { app, bus, useLoad, useInfinite, openOverlay, openers, open, toast } from '../state.js';
import { cx, Img, Avatar, Verified, PageHead, Sentinel, Empty, Spinner, ErrorBox, Skeleton, useDebounced } from './common.jsx';
import { Dialog, confirmBox, actionSheet } from './overlays.jsx';
import { resizeImage } from '../lib/image.js';
import { Rich } from '../lib/rich.jsx';

const err = (e) => toast(e.message, 'error');
const CATS = ['Food and drink', 'Fashion', 'Beauty', 'Technology', 'Home', 'Services', 'Education', 'Health', 'Travel', 'Art and crafts', 'Farming', 'Other'];
export const ProductTile = ({ p }) => <a class="prod" href={'#/product/' + p.id}><span class="prod-p"><Img id={p.media[0].poster || p.media[0].id} alt={p.title} /></span><b>{p.title}</b><span class="prod-m">{p.price || 'Ask for the price'}</span><small class="muted">{p.owner.name}</small></a>;
export function ProductGrid({ owner, q = '', empty }) { const L = useInfinite((cur) => api.products({ owner, q, offset: cur || 0 }), [owner, q]); return <><div class="prods">{L.items.map((p) => <ProductTile key={p.id} p={p} />)}</div><Sentinel L={L} empty={empty} /></>; }
export function Contact({ b, id }) {
  if (!b) return null;
  return <ul class="contact">{b.category && <li><I n="bag" s={16} /> {b.category}</li>}{b.phone && <li><I n="phone" s={16} /> <a class="lnk" href={'tel:' + b.phone.replace(/[^\d+]/g, '')}>{b.phone}</a></li>}{b.email && <li><I n="send" s={16} /> <a class="lnk" href={'mailto:' + b.email}>{b.email}</a></li>}{b.address && <li><I n="pin" s={16} /> {b.address}</li>}{b.shop && <li><I n="link" s={16} /> <a class="lnk" href={b.shop} target="_blank" rel="noopener noreferrer nofollow">{b.shop.replace(/^https?:\/\//, '')}</a></li>}</ul>;
}
export function ShopPage() {
  const [q, setQ] = useState(''), dq = useDebounced(q.trim(), 250);
  return <div class="shop"><PageHead title="Shops and products" right={<a class="btn ghost sm" href="#/business">{app.me.kind === 'business' ? 'Your business' : 'Sell something'}</a>} /><p class="muted lead">Contact the seller to buy. Blue Cench does not take payments.</p><div class="searchbar"><I n="search" s={18} /><input type="search" placeholder="Search products" value={q} onInput={(e) => setQ(e.target.value)} aria-label="Search products" /></div>
    <ProductGrid q={dq} empty={<Empty icon="bag" title={dq ? 'No product with that name' : 'No products yet'} text={dq ? 'Try another word.' : 'Products from business pages show up here.'} />} /></div>;
}
export function ProductPage({ id }) {
  const P = useLoad(() => api.product({ id }), [id]), [n, setN] = useState(0);
  if (P.error) return <ErrorBox error={P.error} />; if (!P.data) return <Spinner />;
  const p = P.data, mine = p.owner.id === app.me.id;
  return (
    <article class="pd"><div class="pd-m">{p.media[n].type === 'video' ? <video src={'/media/' + p.media[n].id} poster={p.media[n].poster && '/media/' + p.media[n].poster} controls playsInline /> : <Img id={p.media[n].id} alt={p.title} />}{p.media.length > 1 && <div class="pd-s">{p.media.map((m, i) => <button key={m.id} type="button" class={cx(i === n && 'on')} onClick={() => setN(i)} aria-label={'Picture ' + (i + 1)}><Img id={m.poster || m.id} alt="" /></button>)}</div>}</div>
      <div class="pd-t"><h1>{p.title}</h1><p class="pd-c">{p.price || 'Ask for the price'}</p>{p.about && <p class="pre"><Rich text={p.about} /></p>}
        <div class="row-btns">{mine ? <><button type="button" class="btn primary" onClick={() => openers.product(p, P.reload)}>Edit</button><button type="button" class="btn ghost" onClick={() => openers.promote(p)}>Promote</button></> : <button type="button" class="btn primary" onClick={() => open('chatWith', p.owner)}>Message the seller</button>}{p.link && <a class="btn ghost" href={p.link} target="_blank" rel="noopener noreferrer nofollow">Open the shop</a>}</div>
        <a class="urow-main" href={'#/u/' + p.owner.username}><Avatar user={p.owner} size={44} /><span class="urow-t"><b class="uname">{p.owner.name}{p.owner.verified && <Verified k={p.owner.verified} />}</b><span class="muted">@{p.owner.username}</span></span></a><Contact b={p.owner.biz} /><p class="hint">Pay the seller directly, and only when you trust them. Report anything that looks like a scam from the seller&rsquo;s profile.</p></div></article>
  );
}
openers.product = (p, done) => openOverlay(({ close }) => {
  const [f, setF] = useState({ title: p?.title || '', price: p?.price || '', about: p?.about || '', link: p?.link || '' }), [pics, setPics] = useState((p?.media || []).map((m) => ({ id: m.id, poster: m.poster }))), [busy, setBusy] = useState(''), file = useRef();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const add = async (e) => { const fs = [...e.target.files].slice(0, 6 - pics.length); e.target.value = ''; for (const x of fs) try { setBusy('Uploading'); const r = await resizeImage(x, 1440), up = await uploadImage(r.blob, r.w, r.h); setPics((l) => [...l, { id: up.id }]); } catch (er) { err(er); } setBusy(''); };
  const save = async () => { setBusy('Saving'); try { await api.saveProduct({ ...f, id: p?.id, media: pics }); close(); toast('Product saved'); bus.emit('products'); done && done(); } catch (e) { err(e); setBusy(''); } };
  return <Dialog title={p ? 'Edit product' : 'New product'} close={close} footer={<button type="button" class="btn primary block" disabled={!!busy || !f.title.trim() || !pics.length} onClick={save}>{busy || 'Save product'}</button>}><div class="form">
    <input ref={file} type="file" accept="image/*" multiple hidden onChange={add} /><div class="thumbs">{pics.map((x) => <span key={x.id}><Img id={x.poster || x.id} alt="" /><button type="button" onClick={() => setPics(pics.filter((y) => y.id !== x.id))} aria-label="Remove picture"><I n="x" s={12} sw={3} /></button></span>)}{pics.length < 6 && <button type="button" class="cmp-add" onClick={() => file.current.click()} aria-label="Add pictures"><I n="plus" s={22} /></button>}</div>
    <label class="lbl" for="pr-t">Name</label><input id="pr-t" class="fld" maxLength={80} value={f.title} onInput={set('title')} /><label class="lbl" for="pr-p">Price</label><input id="pr-p" class="fld" maxLength={30} placeholder="5,000 RWF" value={f.price} onInput={set('price')} /><label class="lbl" for="pr-a">Description</label><textarea id="pr-a" class="fld" rows={4} maxLength={600} value={f.about} onInput={set('about')} /><label class="lbl" for="pr-l">Link to your shop (optional)</label><input id="pr-l" class="fld" type="url" placeholder="https://" maxLength={200} value={f.link} onInput={set('link')} /></div></Dialog>;
}, { label: 'Product', sticky: true });
openers.promote = (p) => actionSheet([3, 7, 14, 30].map((d) => ({ label: d + ' days', onClick: () => api.requestAd({ product: p.id, days: d }).then(() => { toast('Sent. A moderator checks it before it runs.'); bus.emit('products'); }, err) })), 'Promote for free for');
const ST = { pending: 'Waiting for a check', active: 'Running', rejected: 'Not approved', ended: 'Ended' };
export function BusinessPage() {
  const me = app.me, on = me.kind === 'business', b = me.biz || {}, [f, setF] = useState({ category: b.category || '', phone: b.phone || '', email: b.email || '', address: b.address || '', shop: b.shop || '' }), [v, bump] = useState(0), A = useLoad(() => (on ? api.myAds() : Promise.resolve({ items: [] })), [on, v]);
  const save = (want) => api.setBusiness({ ...f, on: want }).then(async () => { app.me = await api.me(); bus.emit('me'); bump(v + 1); toast(want ? 'Business page saved' : 'Business page turned off'); }, err), set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <div class="biz"><PageHead title="Your business" right={on && <button type="button" class="btn primary sm" onClick={() => openers.product(null, () => bump(v + 1))}>New product</button>} />
      {!on && <p class="muted lead">Turn your account into a business page to show products, contact details and promotions. It is free.</p>}
      {on && <section class="card"><h2>Products</h2><ProductGrid key={v} owner={me.id} empty={<Empty icon="bag" title="No products yet" text="Add your first product with a picture and a price."><button type="button" class="btn primary" onClick={() => openers.product(null, () => bump(v + 1))}>New product</button></Empty>} /></section>}
      {on && <section class="card"><h2>Promotions</h2><p class="muted">Open a product and choose Promote. Promotions always carry a &ldquo;Promoted&rdquo; label.</p>{!A.data ? <Skeleton /> : A.data.items.length ? A.data.items.map((a) => <div class="urow" key={a.id}><span class="th"><Img id={a.media.poster || a.media.id} alt="" /></span><span class="urow-t"><b>{a.title}</b><span class="muted">{ST[a.status]}{a.note && ': ' + a.note}. Seen by {a.views}, opened by {a.clicks}</span></span>{['pending', 'active'].includes(a.status) && <button type="button" class="btn ghost sm end" onClick={() => api.endAd({ id: a.id }).then(() => bump(v + 1), err)}>Stop</button>}</div>) : <p class="muted">No promotions yet.</p>}</section>}
      <section class="card"><h2>Contact details</h2><div class="form"><label class="lbl" for="b-c">Kind of business</label><select id="b-c" class="fld" value={f.category} onChange={set('category')}><option value="">Choose</option>{CATS.map((c) => <option key={c}>{c}</option>)}</select>{[['phone', 'Phone', 'tel'], ['email', 'Email', 'email'], ['address', 'Address', 'text'], ['shop', 'Shop link', 'url']].map(([k, l, t]) => <><label class="lbl" for={'b-' + k}>{l}</label><input id={'b-' + k} class="fld" type={t} value={f[k]} onInput={set(k)} /></>)}
        <div class="row-btns"><button type="button" class="btn primary" disabled={!f.category} onClick={() => save(true)}>{on ? 'Save' : 'Create business page'}</button>{on && <button type="button" class="btn ghost danger-t" onClick={async () => { if (await confirmBox({ title: 'Turn off your business page?', text: 'Your products are hidden and promotions stop. You can turn it on again.', ok: 'Turn off', danger: true })) save(false); }}>Turn off</button>}</div></div></section>
    </div>
  );
}
