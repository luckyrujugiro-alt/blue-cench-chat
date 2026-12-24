# Put Blue Cench online for €0

Three free services do the work, and Netlify points your name to them. Your computer can be off. Limits were read in December 2026.

| Part | Service | Free limit |
|---|---|---|
| The app | Render | Sleeps after 15 minutes without anybody; the next visitor waits about a minute. 5 GB of traffic a month |
| Accounts, messages, photos | Neon | 1 GB of storage, 5 GB of traffic a month |
| Relay for calls and big files | Cloudflare Realtime | 1,000 GB a month |

While nobody is online, planned messages and disappearing messages wait until somebody opens the app.

Big files sent with "any size" go from one device to the other, so they do not use the storage. While the app sleeps it cannot ring a phone. If a service asks for a bank card, you can stop there.

1. **Neon:** sign up, make a project named `blue-cench` in Frankfurt, press **Connect** and copy the connection string.
2. **Cloudflare:** sign up, open **Realtime**, then **TURN Server**, create a key. Copy the Turn Token ID and the API Token.
3. **Render:** sign up with GitHub, choose **New**, **Blueprint**, pick `blue-cench-chat`. Paste the string into DATABASE_URL, the ID into CF_TURN_KEY_ID, the token into CF_TURN_API_TOKEN, and your contact email.
4. **Your name:** in Render open the service, **Settings**, **Custom Domains**, add `bluecench.mrshopkicks.com`. In Netlify, DNS of mrshopkicks.com, add one CNAME record: name `bluecench`, value the `....onrender.com` address Render shows. Then in Render, **Environment**, add `PUBLIC_URL` = `https://bluecench.mrshopkicks.com`. Leave the records of the shop alone.
5. **Founder:** open the address and sign up with SETUP_CODE from Render's **Environment** page, before you share the address.

**Email and far calls for free.** Resend: add the domain `bluecench.mrshopkicks.com`, copy its records to Netlify, make a sending key, then in Render, Environment, set `RESEND_API_KEY` and `MAIL_FROM` = `Blue Cench <no-reply@bluecench.mrshopkicks.com>`. Open Relay (metered.ca): sign up, then set `METERED_APP` (your app name) and `METERED_KEY` (the API key). Test both in Dashboard, Server. Without Cloudflare you do not need the CF_TURN boxes.

Moving accounts from your computer: download a full backup (Dashboard, Server), then with Node 20 or newer in this folder, on an online server that has no accounts yet:
`DATABASE_URL="the Neon string" MEDIA_STORE=db node server/restore.js my.bcbackup`

When you grow, move to a rented server with ONLINE.md and the same backup.
