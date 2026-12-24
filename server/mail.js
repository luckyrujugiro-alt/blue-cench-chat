// Email is optional. Resend goes over normal web traffic, so it also works on free hosts that block mail ports. Or use any SMTP server.
import { problem } from './problems.js';
let tr = null;
const FROM = () => process.env.MAIL_FROM || 'Blue Cench <no-reply@localhost>';
export const mailOn = () => !!(process.env.RESEND_API_KEY || process.env.SMTP_URL);
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// A plain, safe page around the same words: links become one button.
export const html = (text) => `<!doctype html><body style="margin:0;background:#eef3fb;font:16px/1.55 Arial,sans-serif;color:#0d1a33"><div style="max-width:520px;margin:0 auto;padding:28px 18px"><div style="background:#0a5cff;color:#fff;font-size:22px;font-weight:bold;padding:20px 26px;border-radius:18px 18px 0 0">Blue Cench</div><div style="background:#fff;padding:26px;border-radius:0 0 18px 18px">${text.split(/\n\n/).map((p) => { const m = /^([^\n]*)\n(https?:\/\/\S+)$/.exec(p); return m ? `<p>${esc(m[1])}</p><p><a href="${esc(m[2])}" style="display:inline-block;background:#0a5cff;color:#fff;text-decoration:none;font-weight:bold;padding:13px 24px;border-radius:12px">Open Blue Cench</a></p><p style="font-size:13px;color:#5a6884;word-break:break-all">${esc(m[2])}</p>` : `<p>${esc(p).replace(/\n/g, '<br>')}</p>`; }).join('')}</div></div></body>`;
export async function sendMail(to, subject, text) {
  if (!mailOn()) throw new Error('Email is not set up');
  try {
    if (process.env.RESEND_API_KEY) {
      const r = await fetch((process.env.RESEND_API || 'https://api.resend.com') + '/emails', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.RESEND_API_KEY.trim(), 'content-type': 'application/json' }, body: JSON.stringify({ from: FROM(), to: [to], subject, text, html: html(text) }), signal: AbortSignal.timeout(12000) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(`the email service answered ${r.status}: ${String(j.message || '').slice(0, 200)}`); }
      return;
    }
    if (!tr) tr = (await import('nodemailer')).default.createTransport(process.env.SMTP_URL);
    await tr.sendMail({ from: FROM(), to, subject, text, html: html(text) });
  } catch (e) { await problem('server', 'Email was not sent: ' + e.message, 'mail').catch(() => {}); throw e; }
}
