# Blue Cench 4.2: what was checked

- The whole online chain on one machine: HTTPS (Caddy), PostgreSQL 16, the call relay (coturn) and two browsers. Sign-up with the setup code, messages, read marks, a video call forced through the relay, going offline, backup.
- Moving a Blue Cench from the built-in database to PostgreSQL: 1,213 records and a photo, identical. Wrong password, damaged file, or a server that has accounts: refused, nothing changed.
- 2,000 people connected, 200 messages a second for 15 seconds: 2,999 sent, 2,999 arrived, 95% within 16 ms. Server and test shared one 2-processor machine.
- The 19 server tests on PostgreSQL and on the built-in database, and every older browser suite.
- **Not run:** `deploy/install.sh` on a real cloud server, and the Docker images. The compose file, the Caddy file and the scripts were checked for mistakes only. The public address does not exist yet. No real phones, no two real networks.

# Blue Cench 4.1: what was checked

- 18 server tests, 4 offline engine tests, and every browser suite, all passing. New suite: `test/ui_studio.py`.
- Every message shape on dark and light, looked at one by one. White words on all 16 colours have a contrast of at least 4.5 to 1.
- Two copies of the packaged Linux app: offline chat, video call, and a 700 MB file.
- An account made with 4.0, opened with 4.1: messages, golden tick, follower and number are kept.
- Offline games and the call for help: tested between two browser windows joined by the real Nearby code over a local network link, not between two phones.
- Not tested: real phones, Windows, Mac, iPhone, real Bluetooth, real notifications on a closed phone.

# Blue Cench 4.0: what was built and what was checked

## New in 3.0
- New look everywhere: near-black and electric blue, the Bluetooth bubble logo, a top bar with search, a home dashboard, real loading and empty states, light theme kept.
- Nearby chat without internet, with requests, ticks, reactions, files, voice notes, encrypted groups that pass from device to device, and calls on the same Wi-Fi.
- Apps for Windows, Linux and Android. One screen that asks for camera, microphone, notifications, location and Bluetooth.
- Chat archive, unread and group filters, group announcements, public groups, shared media page, replies to notes.
- Text posts, choice of who sees a post, cover photos, story reactions, highlight editing.
- Search for people, posts, groups, stories, products and tags. Trending tags.
- Business pages, products, promotions that a moderator approves and that are labelled Promoted. No payments.
- Your statistics and achievements, all worked out by the server from real activity. The blue tick at 100 followers counts only active accounts at least 3 days old.
- Accounts, ticks, Pro payments, promotion checks and reports for the founder. A help page.

## Checked here, with real runs
- 16 groups of server tests on the built-in database, and again on PostgreSQL 16 with Redis. Two servers sharing live messages.
- A 2.0 database opened with 3.0: account, group and note still there.
- Browser tests with 2 or 3 separate accounts: 13 for the new features, 11 for calls with measured sound and moving pictures, 11 for chat, 14 for social on a computer and a phone size, 10 for accounts. All pages fit from 320 to 1920 pixels wide.
- Offline engine: 7 tests over real network links, including a 5 MB file compared byte for byte, a relay that cannot read a group, changed frames, a copied identity and a forged message. 9 screen tests with two devices, including a video call with no server.
- The packaged Linux app: two copies found each other, chatted and made a video call.
- The Android app's network code, run on a computer, against the desktop app's.
- The iPhone app's network code, run on a computer, against the desktop app's, and its screens in a browser with a video call.
- The Bluetooth helper's data path, with the radio replaced by a local link.

## Not checked: no such device was available
- The Invite people link with the real Cloudflare service. It was run with a stand-in.
- **Bluetooth over a real radio**, on any system.
- The Android app on a phone. It builds, is signed, and its network code was run, but its screens and permission prompts were never opened.
- The Windows app on Windows. It has the same code as the Linux app that was run.
- The Mac app by a person. GitHub only checks that it starts.
- The iPhone app on an iPhone. Its screen code was only checked for mistakes against a description of Apple's functions; the first real build happens on GitHub.
- Safari, Firefox, mobile data, push notifications, the Docker image, real Cloudflare TURN.

## Not built
- Bluetooth on iPhone, calls over Bluetooth, calls with more than 6 people.
- Story stickers, drawing and music, GIF search, automatic translation.
- Storage in the cloud for photos (files are on the server's disk).
- End-to-end encryption for online messages.
- Android alerts for online messages while the app is closed.

## Version 4 checks

- 17 server tests, one of them with 100 separate accounts that follow one person until the blue tick comes on.
- Browser tests with several people for every screen, including numbers, live ticks, camera, songs, gifts, Pro and light theme.
- A 2.5 GB file between two browsers, with the connection cut in the middle: identical at the end. A 700 MB file between two copies of the Linux app with no server in between: identical.
- An account made with version 3.2 opened with version 4.
- Not checked: a real 30 GB file, the real song catalogue (tested with a stand-in), phones, Windows and Mac.

## Added in 4.3

Tested here: disk wiped at restart (accounts and a 1.7 MB photo came back, also when three people asked at once), storage limit, backup and move with the photo, 19 of 19 server tests with files in the database, 19 of 19 with the normal set-up. Not tested: the real Render, Neon and Cloudflare accounts.

## Added in 4.4

Tested here: every Pro rule on the server (20 of 20 server tests, on PostgreSQL and built-in), three people in a browser (owner sets a price, trial, wearing styles, a friend sees them, gift, payment confirmed), phone and computer sizes, light and dark, the message before Pro ends, backup and move, free-host start. Not tested: a real mobile money payment, which happens outside the app. The MTN and Airtel codes come from published Rwandan sources and were checked letter by letter, but no real payment was made.

## Added in 4.5

Tested here with stand-ins: an email service, and a real TURN server on this computer. Confirming an email, resetting a password by email, both test buttons, an honest error when the service refuses, and a video call that could only use the relay. The live services are tested on the live site with the same buttons.
