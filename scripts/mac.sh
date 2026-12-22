#!/bin/bash
# Builds the Mac apps (Apple chip and Intel) on a Mac with Xcode. Run npm run build first.
# They are signed for this build only, not by Apple, so macOS asks the person to allow the app the first time.
set -e; cd "$(dirname "$0")/.."; ROOT=$PWD; OUT=${OUT:-$ROOT/release}; EP=${EP:-npx @electron/packager}; W=$(mktemp -d); mkdir -p "$OUT" "$W/icon.iconset"
for s in 16 32 128 256; do sips -z $s $s client/icon-512.png --out "$W/icon.iconset/icon_${s}x$s.png" >/dev/null; sips -z $((s*2)) $((s*2)) client/icon-512.png --out "$W/icon.iconset/icon_${s}x$s@2x.png" >/dev/null; done; iconutil -c icns "$W/icon.iconset" -o "$W/icon.icns"
cat > "$W/extra.plist" <<'P'
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>NSCameraUsageDescription</key><string>For video calls, photos and stories.</string><key>NSMicrophoneUsageDescription</key><string>For calls and voice notes.</string><key>NSLocalNetworkUsageDescription</key><string>To chat with devices around you without internet.</string><key>NSLocationUsageDescription</key><string>Only when you choose to send your location.</string></dict></plist>
P
S="$W/src"; mkdir -p "$S/client"; cp -R server migrations dist desktop apps package.json package-lock.json "$S/"; cp client/icon-512.png "$S/client/"; rm -rf "$S/desktop/btbridge.c" "$S/desktop/bin"
(cd "$S" && npm ci --omit=dev --no-audit --no-fund --silent && node -e "const p=require('./package.json');p.main='desktop/main.mjs';p.productName='Blue Cench';delete p.devDependencies;delete p.scripts;require('fs').writeFileSync('package.json',JSON.stringify(p))")
for A in arm64 x64; do
  $EP "$S" "Blue Cench" --platform=darwin --arch=$A --electron-version=45.8.2 --out="$W/out" --overwrite --no-prune --no-asar --icon="$W/icon.icns" --app-bundle-id=com.bluecench.app --extend-info="$W/extra.plist"
  D="$W/out/Blue Cench-darwin-$A"; codesign --force --deep --sign - "$D/Blue Cench.app"; codesign --verify --deep "$D/Blue Cench.app"
  mkdir "$W/dmg-$A"; cp -R "$D/Blue Cench.app" "$W/dmg-$A/"; ln -s /Applications "$W/dmg-$A/Applications"
  hdiutil create -quiet -volname "Blue Cench" -srcfolder "$W/dmg-$A" -ov -format UDZO "$OUT/BlueCenchChat-Mac-$([ $A = arm64 ] && echo AppleChip || echo Intel).dmg"
done
# Start the app that fits this Mac and see that it opens its server.
"$W/out/Blue Cench-darwin-$(node -p process.arch)/Blue Cench.app/Contents/MacOS/Blue Cench" & P=$!
for i in $(seq 60); do curl -sf http://127.0.0.1:3000/health >/dev/null && { echo "the Mac app starts"; kill $P; ls -la "$OUT"; exit 0; }; sleep 1; done; kill $P; echo "the Mac app did not start"; exit 1
