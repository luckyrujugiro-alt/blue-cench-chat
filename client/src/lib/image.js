// Picture helpers: read a file, shrink it, and turn it into a JPEG ready to upload.
export function readDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error('Could not read that file.'));
    fr.readAsDataURL(blob);
  });
}
async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch {}
  }
  const url = await readDataUrl(file);
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('That file is not a picture we can open.'));
    im.src = url;
  });
}
const toBlob = (c, q) => new Promise((res) => c.toBlob(res, 'image/jpeg', q));

export async function resizeImage(file, max = 1440, quality = 0.86) {
  if (!/^image\//.test(file.type || '')) throw new Error('Choose a picture (JPEG, PNG, WebP or GIF).');
  const im = await decode(file);
  const w0 = im.width || im.naturalWidth, h0 = im.height || im.naturalHeight;
  const k = Math.min(1, max / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(im, 0, 0, w, h);
  if (im.close) im.close();
  const blob = await toBlob(c, quality);
  if (!blob) throw new Error('Could not prepare that picture.');
  return { blob, w, h };
}
export async function cropSquare(file, size = 400) {
  const im = await decode(file);
  const w0 = im.width || im.naturalWidth, h0 = im.height || im.naturalHeight;
  const s = Math.min(w0, h0);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(im, (w0 - s) / 2, (h0 - s) / 2, s, s, 0, 0, size, size);
  if (im.close) im.close();
  const blob = await toBlob(c, 0.88);
  if (!blob) throw new Error('Could not prepare that picture.');
  return { blob, w: size, h: size };
}
