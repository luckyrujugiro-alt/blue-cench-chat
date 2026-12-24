# Blue Cench

Messages, groups, voice notes, voice and video calls, photos, videos, stories and notes, plus **Nearby**: chat between devices with no internet, over Bluetooth or Wi-Fi.

## Which file do I need?

| Device | File | How |
| --- | --- | --- |
| Windows 10 or 11 | [BlueCenchChat-Setup.exe](https://github.com/luckyrujugiro-alt/blue-cench-chat/releases/latest/download/BlueCenchChat-Setup.exe) | Double-click it. Windows may say the publisher is unknown, because the app has no paid certificate: choose More info, then Run anyway. When the firewall asks, allow private networks. |
| Android 7 or newer | [BlueCenchChat.apk](https://github.com/luckyrujugiro-alt/blue-cench-chat/releases/latest/download/BlueCenchChat.apk) | Open it on the phone and allow installing from this source. It can also be downloaded from your computer: open Nearby in the phone's browser. |
| Ubuntu, Debian, Mint | [BlueCenchChat.deb](https://github.com/luckyrujugiro-alt/blue-cench-chat/releases/latest/download/BlueCenchChat.deb) | `sudo apt install ./BlueCenchChat.deb` |
| Fedora, Arch and other 64-bit Linux | [BlueCenchChat-Linux.tar.gz](https://github.com/luckyrujugiro-alt/blue-cench-chat/releases/latest/download/BlueCenchChat-Linux.tar.gz) | Unpack it and run `./blue-cench` in the folder. |
| Mac with an Apple chip (M1 and newer) | [BlueCenchChat-Mac-AppleChip.dmg](https://github.com/luckyrujugiro-alt/blue-cench-chat/releases/latest/download/BlueCenchChat-Mac-AppleChip.dmg) | Drag it into Applications. The first time, allow it in System Settings, Privacy & Security, Open Anyway. No Bluetooth and no Invite button on Mac. |
| Mac with Intel | [BlueCenchChat-Mac-Intel.dmg](https://github.com/luckyrujugiro-alt/blue-cench-chat/releases/latest/download/BlueCenchChat-Mac-Intel.dmg) | The same. |
| iPhone, iPad, in Safari | none | On a computer with the app, press **Invite people**, then **Make a link**. Open the link in Safari, tap Share, then Add to Home Screen. Everything except Nearby. |
| iPhone, iPad (iOS 15 or newer), as an app | [BlueCenchChat.ipa](https://github.com/luckyrujugiro-alt/blue-cench-chat/releases/latest/download/BlueCenchChat.ipa) | Install it from a computer with [Sideloadly](https://sideloadly.io) and your Apple ID. With a free Apple ID it must be installed again every 7 days. An Apple developer account (99 USD a year) removes that. |
| A server, or your own changes | this repository | See "Start it from the source" |

The Windows and Linux apps contain the whole server. Other people on your Wi-Fi can use it from their phones and computers while the app is open.

## New in version 4.5

- Email through Resend (`RESEND_API_KEY`, `MAIL_FROM`), which also works on free hosts that block mail ports.
- Call relay through Open Relay (`METERED_APP`, `METERED_KEY`), 20 GB a month for free.
- Dashboard, Server: test buttons that send a real email and ask the relay for a real address.

## New in version 4.4

- Cench Pro page with a member card, a place to try styles on, plans, a free trial, gifts and payment history.
- Pro styles that friends see: 8 frames, 6 names, 8 message styles, 6 profiles, 8 badges. They hide by themselves when Pro ends.
- With Pro: stories up to 3 days, 7 days to fix a message, a 400 letter bio, 6 links, files four times as big, 10 wallpapers.
- The owner sets the price, discounts and trial in Dashboard, Pro, and confirms each payment. No money goes through the app.
- Paying by phone in Rwanda: one press opens the right MTN MoMo or Airtel Money code with the owner's number and the price. On a computer there is a QR code.
- Fixed: the app now follows the file limits of the server it is connected to.

## New in version 4.3

- Runs on free hosting: Render, Neon and Cloudflare. See [FREE.md](FREE.md).
- Photos and files can live in the database, with a storage limit so chat never stops.

## New in version 4.2

- **Ready for the cloud:** one command puts Blue Cench on an Ubuntu server with PostgreSQL, HTTPS, a call relay, daily backups and safe updates. See [ONLINE.md](ONLINE.md).
- **Move your accounts:** Dashboard, Server, Download a full backup. The file is locked with your password and can be loaded on an empty server.
- **Server page for the founder:** address, relay, email, disk, processor, and what went wrong in the app or on the server.
- **Promotion results:** views, clicks and a switch to turn promotions off. They are never shown inside private chats.
- **Public pages:** About, Contact, Privacy, Terms and Cookies.
- **Blue Cench worldwide:** the Windows, Mac, Linux and Android apps show a button for the online address as soon as it answers.

## New in version 4.1

- **The Bluetooth logo is back.**
- **Founder badge and follower goal:** the owner has a badge on the profile and a goal bar on the dashboard. The goal can be chosen; the follower count is always the real one.
- **Design studio** (More, Design studio): 14 ready-made looks, 16 colours or your own, 16 backgrounds, 12 message shapes, 19 wallpapers, picture shapes, 14 picture frames, 10 name styles, 8 profile colours, sizes, corners, buttons and movement. A look can be shared as a short code.
- **Together in a chat:** polls, shared lists, events, tic-tac-toe, four in a row, dice, coin and "pick for us". They also work in Nearby, with no server. Type `/` in a message to see the commands.
- **Sending:** effects, hidden words, drawings, quick answers, sums (`12*4=`), send later, and photos or videos for one look. The server deletes such a photo when it is opened. A person can still photograph the screen.
- **Keeping:** saved messages, reminders, a chat with yourself, disappearing messages, numbers about a chat, a text copy of a chat.
- **Safety:** an app lock with a code (it does not encrypt the device), quiet hours, and a download of your own data.
- **Offline tools:** a call for help that sounds an alarm on Blue Cench devices in reach and is passed on by them, a whistle, an SOS light and big words. It does not call the police or an ambulance.

## New in version 4

- **New look:** a neon chat dashboard, stories strip, 15 fonts, 16 chat wallpapers, your own photo behind a chat, snow and festive lights in December.
- **Sign up in steps:** name, username, birthday (private, at least 13 years old), password, and how the person found the app.
- **Ticks:** the founder has the golden tick and gives blue and golden ticks. Reaching 100 genuine followers switches the blue tick on by itself. Ticks are never sold. A new tick also shows the account to more people for 7 days.
- **Cench numbers:** every account has a 9 digit number. Call or message anyone on the same Blue Cench with it. It is not a phone number.
- **Files of any size:** files over 50 MB go straight from device to device over an encrypted WebRTC channel, in chats and in Nearby. Nothing is stored on the server. A broken connection goes on where it stopped. Chrome, Edge and the apps for Windows, Mac, Linux and Android can save files of any size. Both people keep Blue Cench open.
- **Camera, gifts, songs, moving stories.** Online songs are the 30 second previews of the iTunes catalogue.
- **Cench Pro:** the founder sets a price and how people pay. The app never takes a payment. The founder confirms each one.

## Nearby: chat without internet

Open **Nearby** on two devices that have the app.

- **Same Wi-Fi or hotspot:** they find each other within a few seconds. One phone can simply turn on its hotspot, with no mobile data. Messages, photos, files of any size, voice notes, voice calls and video calls work.
- **Bluetooth:** press **Look for devices**, then Connect. Some devices ask to be paired first. Messages, photos, files and voice notes work, slowly for big files. Calls do not, because Bluetooth is too slow for them.
- **Groups:** messages pass from device to device, up to 6 steps, so they can reach people beyond the range of one device. They are kept for a day for members who arrive later.
- **Privacy:** chats and groups are encrypted between the devices (P-256 key agreement, AES-256-GCM) and stored only on them. Compare the safety code to be sure who you talk to. The room called Everyone nearby is open to everyone in range. The encryption has not been checked by an outside expert.
- **iPhone:** the iPhone app chats with every other device on the same Wi-Fi or hotspot, and with other iPhones when Wi-Fi is only switched on. It cannot use Bluetooth with Android phones or computers, because Apple does not allow that kind of Bluetooth. Apple pauses apps in the background, so keep it open.

## Start it from the source

1. Install Node.js (LTS, version 20 or newer) from https://nodejs.org.
2. Double-click `start-windows.bat`. The first start downloads the libraries.
3. Your browser opens http://localhost:3000. The first account you create becomes the **founder**. Save the recovery codes it shows you.

On Mac or Linux: `npm install`, `npm run build`, then `npm start`.

From GitHub, run `npm install` and `npm run build` once first.

## Use it on phones

Browsers only allow the microphone and camera on a secure address, so use one that starts with **https://**.

- **Android app:** open the Online tab. It lists the Blue Cench on your Wi-Fi by itself.
- **Same Wi-Fi, in a browser:** open the `https://192.168...:3443` address printed in the window. The browser warns once, because the certificate is home-made. Choose Advanced, then continue. If Windows asks, allow Node.js on private networks.
- **Anywhere:** press **Invite people** in the Windows or Linux app, or run `share-online-windows.bat` with the source version. It uses a free Cloudflare quick tunnel and prints an https address that works on mobile data too. The address changes each time.
- **For real use:** put it on a server with a domain. See "Host it" below.

Then open Settings and press **Run the check** under "Call check". It tests the microphone, the camera and the network of that device.

## Calls between different networks

Calls go directly between devices when they can. Some mobile networks block that, and then a **TURN relay** must carry the call. Without one, some calls on mobile data will not connect. No free app can avoid this.

| Option | Cost (checked 22 December 2026) | Set |
| --- | --- | --- |
| Cloudflare Realtime TURN | First 1,000 GB each month free, then $0.05 per GB | `CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN` |
| Your own coturn | The software is free. You pay for a small server with a public address | `TURN_URLS`, `TURN_SECRET` |

A one-to-one video call through a relay uses up to about 1.3 GB an hour. A voice call uses about 0.03 GB an hour.

Up to 6 people can be in one call, because every device sends its video to every other device. Bigger calls need a media server such as LiveKit, which is not included yet.

## Settings

Copy `.env.example` to `.env`, fill in what you need, and start with `node --env-file=.env server/index.js`. Keep `.env` private.

| Service | Needed for | Without it |
| --- | --- | --- |
| PostgreSQL (`DATABASE_URL`) | Many users, more than one server | A built-in PostgreSQL saves to `data/db` |
| Redis (`REDIS_URL`) | More than one server | One server works without it |
| SMTP email (`SMTP_URL`) | Email confirmation and reset links | People reset passwords with recovery codes |
| TURN relay | Calls on strict mobile networks | Those calls fail |
| Phones finding this computer (`LAN_BEACON`) | The Online tab in the Android app | On. Set it to 0 to turn it off |
| Browser push | Alerts while the app is closed | Built in. Needs https. No account needed |

## Host it

The `Dockerfile` runs anywhere that runs Docker. You need PostgreSQL (`DATABASE_URL`), a **permanent disk** mounted at `/data` for photos and videos, and https in front.

Free hosting has limits. Render's free web service sleeps after 15 minutes without traffic and loses local files when it restarts, so uploads would disappear. Neon's free PostgreSQL gives 1 GB per project. That is fine for a trial, not for real users.

## Growing to a million accounts

The database was filled with 1,000,000 accounts, 1,000,000 posts and 2,000,000 messages, and the main screens were timed on a 2-core machine. People search took about 50 ms, opening a chat 3 ms, the home feed 13 ms and the chat list 30 ms. That shows the queries scale. It does not mean one server can hold a million people online at the same time. For that you need:

- several app servers behind a load balancer, with `REDIS_URL` set (tested with two servers)
- a managed PostgreSQL with backups and a connection pooler
- object storage and a CDN for photos and videos. **Not built yet:** files are on the server's disk, so all servers must share that disk
- TURN relays close to your users

## Your data

Everything is in the `data` folder. Stop the server, then copy the folder to back it up. Never share it: it holds accounts, messages and keys.

The apps keep it in `%APPDATA%\Blue Cench\server` on Windows and `~/.config/Blue Cench/server` on Linux. Settings go in a file called `.env` one folder up.

Online messages travel over https and are protected by access rules. They are **not** end-to-end encrypted, so whoever runs the server could read the database. Calls are encrypted between devices by the browser.

## For developers

```
server/      HTTP, WebSocket, media storage, rules in server/rpc/
migrations/  database schema, applied at start
client/      web app (Preact, plain CSS); client/src/nearby/ is the offline engine
desktop/     Windows and Linux app, and the Bluetooth helper (btbridge.c)
android/     Android app (Java, no Gradle needed)
ios/         iPhone app (Objective-C and C), built on GitHub's Macs with scripts/ios.sh
test/        server tests and browser tests
```

`npm install`, `npm run build`, then `test/restart.sh` starts a clean test server on port 3111. `npm test` runs the server tests. The browser tests (`test/ui_*.py`) need Python, Playwright and Chrome. `ui_calls.py` blocks UDP with iptables for a few seconds, so run it as root on Linux only. Run `test/restart.sh` before each file.

`scripts/desktop.sh` and `scripts/android.sh` build the apps; each says at the top what it needs. **Android updates must be signed with the same key.** Keep the key folder safe and never put it on GitHub.

Emoji names come from emojibase (MIT). Icons follow Feather (MIT). Fonts: Figtree and 14 more, all OFL, see `client/fonts/LICENSES.txt`.
