// The Blue Cench that is online for everybody. The apps show it as soon as it answers.
import { useState, useEffect } from 'preact/hooks';
import { I } from './icons.jsx';
export const WORLD = 'https://bluecench.mrshopkicks.com';
export function useWorld() {
  const [on, setOn] = useState(false);
  useEffect(() => { if (location.origin === WORLD || !window.bcNative) return; const c = new AbortController(), t = setTimeout(() => c.abort(), 8000); fetch(WORLD + '/health', { signal: c.signal, credentials: 'omit' }).then((r) => r.json()).then((j) => setOn(j.ok === true && j.app === 'blue-cench'), () => {}).finally(() => clearTimeout(t)); return () => c.abort(); }, []);
  return on;
}
export const openWorld = () => window.bcNative.call('openServer', { url: WORLD });
export function WorldCard() { return useWorld() ? <button type="button" class="world" onClick={openWorld}><I n="globe" s={24} /><span><b>Blue Cench worldwide</b><small>Talk with people in every country</small></span></button> : null; }
