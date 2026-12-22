// Email is optional. Without SMTP_URL the app says so, and people reset passwords with their recovery codes.
let tr = null;
export const mailOn = () => !!process.env.SMTP_URL;
export async function sendMail(to, subject, text) {
  if (!mailOn()) throw new Error('SMTP_URL is not set');
  if (!tr) tr = (await import('nodemailer')).default.createTransport(process.env.SMTP_URL);
  await tr.sendMail({ from: process.env.MAIL_FROM || 'Blue Cench <no-reply@localhost>', to, subject, text });
}
