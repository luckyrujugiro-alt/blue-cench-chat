#!/bin/bash
# Builds BlueCenchChat.ipa. Needs a Mac with Xcode (GitHub's free Macs do). Run npm run build first.
# The file is not signed: Sideloadly or AltStore signs it with the person's own Apple ID when it is installed.
set -e; cd "$(dirname "$0")/.."; OUT=${OUT:-$PWD/release}; V=$(node -p "require('./package.json').version"); W=$(mktemp -d); A="$W/Payload/BlueCench.app"; mkdir -p "$A" "$OUT"
xcrun -sdk iphoneos clang -arch arm64 -miphoneos-version-min=15.0 -O2 -fobjc-arc -fmodules -Wall -Wno-unguarded-availability-new -Werror=objc-method-access -framework UIKit -framework WebKit -framework AVFoundation -framework Security -framework MultipeerConnectivity -framework UserNotifications -o "$A/BlueCench" ios/main.m ios/net.c
xcrun strip -x "$A/BlueCench"; cp -R android/assets "$A/assets"; sed "s/VERSION/$V/g" ios/Info.plist > "$A/Info.plist"; plutil -convert binary1 "$A/Info.plist"; printf 'APPL????' > "$A/PkgInfo"
for s in "60@2x 120" "60@3x 180" "76@2x~ipad 152"; do set -- $s; sips -z $2 $2 client/icon-512.png --out "$A/Icon$1.png" >/dev/null; done
(cd "$W" && zip -qry "$OUT/BlueCenchChat.ipa" Payload); ls -la "$OUT/BlueCenchChat.ipa"; file "$A/BlueCench"
