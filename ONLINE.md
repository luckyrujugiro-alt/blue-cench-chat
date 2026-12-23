# Put Blue Cench online for everybody

No money yet? See [FREE.md](FREE.md).

One small cloud server runs everything: the app, PostgreSQL, HTTPS, the call relay and daily backups. Your own computer can be off.
The shop at mrshopkicks.com stays on Netlify. Netlify only points four extra names to the new server.

## 1. Get a server

Any provider with **Ubuntu 24.04**, 2 processors, 4 GB memory and a public IPv4 address. Prices were checked in December 2026; look again before you pay.

| Provider | Price | Good to know |
|---|---|---|
| Hetzner CX23 | about €6 a month, before tax | Best value. It was often sold out in December |
| Oracle Always Free | €0 | Needs a bank card to sign up. Often "out of capacity", and a server that is hardly used can be taken back. Open the ports below in its network rules too |
| DigitalOcean, Contabo, Vultr and others | look on their site | Same steps |

If the provider has its own firewall, allow: 22, 80, 443 (TCP and UDP), 3478 (TCP and UDP) and 49160 to 49400 (UDP).

## 2. Point the names to it

In Netlify: open **Domains**, choose **mrshopkicks.com**, find **DNS records** and **Add new record**, four times. Do not change the records that are there.

| Type | Name | Value |
|---|---|---|
| A | bluecench | the server's IPv4 address |
| A | api | the same address |
| A | admin | the same address |
| A | cdn | the same address |

## 3. Install

On your computer open Git Bash and log in to the server with `ssh root@SERVER-ADDRESS`. Then:

```
git clone https://github.com/luckyrujugiro-alt/blue-cench-chat bluecench
cd bluecench/deploy
./install.sh
```

It asks for a contact email and your name, then does the rest. At the end it checks https://bluecench.mrshopkicks.com. On Oracle write `sudo ./install.sh`.

## 4. Bring your accounts

1. In Blue Cench on your computer (version 4.2): **Dashboard, Server, Download a full backup**.
2. Send it to the server from Git Bash: `scp ~/Downloads/blue-cench-*.bcbackup root@SERVER-ADDRESS:bluecench/deploy/`
3. On the server: `./load-backup.sh blue-cench-DATE.bcbackup`

Or start new: open the address and sign up with the setup code the installer shows. The first account is the founder.

## 5. Optional

- **Email** (password reset): make a Google app password, then in `deploy/.env` set `SMTP_URL=smtps://you%40gmail.com:APP-PASSWORD@smtp.gmail.com` and `MAIL_FROM=Blue Cench <you@gmail.com>`. Run `./install.sh` again.
- **New versions:** `./update.sh`. It makes a backup first and goes back if the new version does not start.
- **Google AdSense:** needs your own Google account and Google's approval. When you have it, put the line Google gives you in `ADS_TXT=` in `deploy/.env`. No Google ads are in the app now.

## Good to know

- `admin.` opens the dashboard inside the app. `api.` is the same server. `cdn.` gives only public files; private photos always need a login.
- One test on a 2-processor machine: 2,000 people connected and 200 messages a second, none lost, on the same machine as the test. The real internet is slower. For more people, use a bigger server first; several app servers can then share one PostgreSQL and one Redis (`REDIS_URL`), with shared media storage.
- Backups on the server do not help if the whole server is lost. Download one to your computer every week.
- The privacy page and terms are a careful start, not legal advice. Have someone who knows Rwandan data protection law read them.
