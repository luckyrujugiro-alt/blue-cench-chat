// Reads a video file: size, length and a still picture to show before it plays.
export async function readVideo(file) {
  const url = URL.createObjectURL(file), v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  const once = (e, ms = 12000) => new Promise((ok, no) => { v.addEventListener(e, ok, { once: true }); v.addEventListener('error', () => no(new Error('This video cannot be opened by the browser. Try an MP4 file.')), { once: true }); setTimeout(() => no(new Error('This video took too long to open.')), ms); });
  try {
    await once('loadeddata');
    if (!isFinite(v.duration)) { v.currentTime = 1e7; await once('durationchange').catch(() => {}); }
    const dur = isFinite(v.duration) ? v.duration : 0, seek = once('seeked');
    v.currentTime = Math.min(0.6, dur / 3); await seek.catch(() => {});
    const k = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(v.videoWidth * k)); c.height = Math.max(1, Math.round(v.videoHeight * k));
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return { w: v.videoWidth, h: v.videoHeight, dur, poster: await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8)), pw: c.width, ph: c.height };
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
