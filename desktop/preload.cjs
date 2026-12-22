// The only door between the page and the computer: a short list of calls for nearby chat.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('bcNative', {
  platform: { win32: 'windows', darwin: 'mac' }[process.platform] || process.platform,
  call: async (m, a) => { const r = await ipcRenderer.invoke('bc', String(m), a || {}); if (r.x) throw new Error(r.x); return r.v; },
  on: (f) => { const g = (_, e) => f(e); ipcRenderer.on('bc', g); return () => ipcRenderer.removeListener('bc', g); },
});
